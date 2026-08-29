import { db } from '../db';

export interface ConflictAlert {
  id: string;
  type: 'ROOM_OVERLOAD' | 'SESSION_OVERLAP';
  severity: 'HIGH' | 'CRITICAL';
  title: string;
  description: string;
  eventId: string;
  metadata: any;
}

export async function detectEventConflicts(eventId: string): Promise<ConflictAlert[]> {
  const rooms = await db.room.findMany({
    where: { eventId },
    include: { sessions: true },
  });

  const sessions = await db.session.findMany({
    where: { eventId },
    include: { room: true },
  });

  const alerts: ConflictAlert[] = [];

  // 1. Room capacity overflows
  for (const session of sessions) {
    if (session.expectedAttendance > session.room.capacity) {
      alerts.push({
        id: `capacity-overflow-${session.id}`,
        type: 'ROOM_OVERLOAD',
        severity: 'CRITICAL',
        title: `Room Overcapacity: ${session.room.name}`,
        description: `Session "${session.title}" expects ${session.expectedAttendance} attendees, but room capacity is ${session.room.capacity}.`,
        eventId,
        metadata: {
          sessionId: session.id,
          sessionTitle: session.title,
          roomId: session.roomId,
          roomName: session.room.name,
          capacity: session.room.capacity,
          expected: session.expectedAttendance,
        },
      });
    }
  }

  // 2. Room double-bookings (sessions overlapping in the same room)
  for (const room of rooms) {
    const roomSessions = room.sessions;
    for (let i = 0; i < roomSessions.length; i++) {
      for (let j = i + 1; j < roomSessions.length; j++) {
        const s1 = roomSessions[i];
        const s2 = roomSessions[j];

        // Overlap: StartA < EndB AND StartB < EndA
        const start1 = new Date(s1.startTime).getTime();
        const end1 = new Date(s1.endTime).getTime();
        const start2 = new Date(s2.startTime).getTime();
        const end2 = new Date(s2.endTime).getTime();

        if (start1 < end2 && start2 < end1) {
          alerts.push({
            id: `session-overlap-${s1.id}-${s2.id}`,
            type: 'SESSION_OVERLAP',
            severity: 'HIGH',
            title: `Schedule Overlap: ${room.name}`,
            description: `Session "${s1.title}" and "${s2.title}" overlap in room ${room.name}.`,
            eventId,
            metadata: {
              roomName: room.name,
              sessionA: { id: s1.id, title: s1.title, start: s1.startTime, end: s1.endTime },
              sessionB: { id: s2.id, title: s2.title, start: s2.startTime, end: s2.endTime },
            },
          });
        }
      }
    }
  }

  return alerts;
}
