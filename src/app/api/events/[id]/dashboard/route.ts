import { NextRequest, NextResponse } from 'next/server';
import { db } from '../../../../../lib/db';
import { getSession } from '../../../../../lib/auth';
import { detectEventConflicts } from '../../../../../lib/services/conflict';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: eventId } = await params;

    // Verify event exists
    const event = await db.event.findUnique({
      where: { id: eventId },
    });

    if (!event) {
      return NextResponse.json({ error: 'Event not found' }, { status: 404 });
    }

    // Fetch rooms and sessions
    const rooms = await db.room.findMany({
      where: { eventId },
      include: {
        sessions: {
          orderBy: { startTime: 'asc' },
        },
      },
    });

    const sessions = await db.session.findMany({
      where: { eventId },
      include: { room: true },
      orderBy: { startTime: 'asc' },
    });

    // Fetch tasks
    const tasks = await db.task.findMany({
      where: { eventId },
      orderBy: { deadline: 'asc' },
    });

    // Fetch incidents
    const incidents = await db.incident.findMany({
      where: { eventId },
      orderBy: { createdAt: 'desc' },
    });

    // Fetch participants statistics
    const totalParticipants = await db.participant.count({
      where: { eventId },
    });

    const checkedInParticipants = await db.participant.count({
      where: { eventId, checkedIn: true },
    });

    // Fetch audit logs
    const auditLogs = await db.auditLog.findMany({
      where: { eventId },
      orderBy: { timestamp: 'desc' },
      take: 10,
    });

    // Detect schedule conflicts dynamically
    const conflicts = await detectEventConflicts(eventId);

    return NextResponse.json({
      event,
      rooms,
      sessions,
      tasks,
      incidents,
      stats: {
        totalParticipants,
        checkedInParticipants,
        checkInRate: totalParticipants > 0 ? Math.round((checkedInParticipants / totalParticipants) * 100) : 0,
      },
      conflicts,
      auditLogs,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
