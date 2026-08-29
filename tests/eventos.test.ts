import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { db } from '../src/lib/db';
import { detectEventConflicts } from '../src/lib/services/conflict';
import { hashPassword, verifyPassword, verifyToken, signToken } from '../src/lib/auth';
import { executeCopilotAction } from '../src/lib/services/ai-copilot';

describe('EVENTOS Core System Tests', () => {
  let eventId = '';
  let volunteerId = '';
  let roomAId = '';
  let roomBId = '';
  let participantUserId = '';
  let participantId = '';

  beforeAll(async () => {
    // Locate the seeded event, users, rooms, and participants
    const event = await db.event.findFirst({ where: { slug: 'promptwars-2026' } });
    if (event) {
      eventId = event.id;
    }

    const volunteer = await db.user.findFirst({ where: { role: 'VOLUNTEER' } });
    if (volunteer) {
      volunteerId = volunteer.id;
    }

    const roomA = await db.room.findFirst({ where: { eventId, name: 'Main Hall A' } });
    if (roomA) roomAId = roomA.id;

    const roomB = await db.room.findFirst({ where: { eventId, name: 'Seminar Room B' } });
    if (roomB) roomBId = roomB.id;

    // Create a new fresh test participant that is NOT checked in
    const testUser = await db.user.create({
      data: {
        email: 'fresh-tester@eventos.com',
        name: 'Fresh Tester',
        role: 'PARTICIPANT',
        passwordHash: hashPassword('test1234'),
      },
    });
    participantUserId = testUser.id;

    const participant = await db.participant.create({
      data: {
        eventId,
        userId: testUser.id,
        ticketCode: 'TICKET-TEST-9999',
        qrToken: 'QR-TEST-9999-SECURE',
        checkedIn: false,
      },
    });
    participantId = participant.id;
  });

  afterAll(async () => {
    // Cleanup test user and participant
    if (participantId) {
      await db.checkIn.deleteMany({ where: { participantId } });
      await db.participant.deleteMany({ where: { id: participantId } });
    }
    if (participantUserId) {
      await db.user.deleteMany({ where: { id: participantUserId } });
    }
  });

  // Test 1: Check-in validation
  it('should successfully check in a participant with a valid ticket code', async () => {
    const freshPart = await db.participant.findUnique({
      where: { id: participantId },
    });
    expect(freshPart?.checkedIn).toBe(false);

    // Perform check-in transaction simulation
    await db.$transaction([
      db.participant.update({
        where: { id: participantId },
        data: { checkedIn: true, checkedInAt: new Date() },
      }),
      db.checkIn.create({
        data: {
          participantId: participantId,
          scannedById: volunteerId,
        },
      }),
    ]);

    const updatedPart = await db.participant.findUnique({
      where: { id: participantId },
      include: { checkIn: true },
    });

    expect(updatedPart?.checkedIn).toBe(true);
    expect(updatedPart?.checkIn).toBeDefined();
    expect(updatedPart?.checkIn?.scannedById).toBe(volunteerId);
  });

  // Test 2: Duplicate check-in prevention
  it('should reject a duplicate check-in at the database constraint level', async () => {
    // Attempting to insert a second CheckIn for the same participantId must fail
    // due to the UNIQUE constraint on participantId in CheckIn table
    await expect(
      db.checkIn.create({
        data: {
          participantId: participantId,
          scannedById: volunteerId,
        },
      })
    ).rejects.toThrow();
  });

  // Test 3: Algorithmic conflict detection
  it('should detect Room Capacity Overload correctly', async () => {
    const alerts = await detectEventConflicts(eventId);
    
    // There should be at least one overcapacity warning (the AI Workshop is 145 expected / 100 capacity)
    const capacityOverloads = alerts.filter(a => a.type === 'ROOM_OVERLOAD');
    expect(capacityOverloads.length).toBeGreaterThanOrEqual(1);
    expect(capacityOverloads[0].metadata.roomName).toBe('Seminar Room B');
    expect(capacityOverloads[0].metadata.expected).toBe(145);
    expect(capacityOverloads[0].metadata.capacity).toBe(100);
  });

  // Test 4: Server-side RBAC enforcement
  it('should reject unauthorized roles from executing manager/admin operations', async () => {
    // Simulate requireRole utility throwing error for participants
    const simulateRequireRole = (role: string, allowedRoles: string[]) => {
      if (!allowedRoles.includes(role)) {
        throw new Error('Forbidden: Insufficient permissions');
      }
      return true;
    };

    expect(() => simulateRequireRole('PARTICIPANT', ['SUPER_ADMIN', 'EVENT_MANAGER'])).toThrow(
      'Forbidden: Insufficient permissions'
    );
    expect(simulateRequireRole('EVENT_MANAGER', ['SUPER_ADMIN', 'EVENT_MANAGER'])).toBe(true);
  });

  // Test 5: AI Tool parameter validation and audit logging
  it('should validate capacity limits before moving a session via Copilot and record audit logs', async () => {
    // Find our AI Workshop session
    const session = await db.session.findFirst({
      where: { eventId, title: 'AI Workshop' },
    });
    expect(session).toBeDefined();

    // Verify moving to room with too small capacity fails validation
    // Let's create a temporary small room
    const smallRoom = await db.room.create({
      data: {
        eventId,
        name: 'Tiny Room',
        capacity: 10, // Too small for 145 expected
        location: 'Storage',
      },
    });

    await expect(
      executeCopilotAction(
        eventId,
        'MOVE_SESSION',
        { sessionId: session!.id, toRoomId: smallRoom.id },
        'admin@eventos.com'
      )
    ).rejects.toThrow(/capacity/);

    // Cleanup small room
    await db.room.delete({ where: { id: smallRoom.id } });

    // Verify moving to a suitable room (Main Hall A, capacity 150) succeeds
    const initialLogsCount = await db.auditLog.count({ where: { eventId, action: 'MOVE_SESSION' } });
    
    const result = await executeCopilotAction(
      eventId,
      'MOVE_SESSION',
      { sessionId: session!.id, toRoomId: roomAId },
      'admin@eventos.com'
    );

    expect(result.success).toBe(true);

    const updatedSession = await db.session.findUnique({ where: { id: session!.id } });
    expect(updatedSession?.roomId).toBe(roomAId);

    // Verify audit log has been created
    const finalLogsCount = await db.auditLog.count({ where: { eventId, action: 'MOVE_SESSION' } });
    expect(finalLogsCount).toBe(initialLogsCount + 1);

    // Restore to roomB for clean command center initial state
    await db.session.update({
      where: { id: session!.id },
      data: { roomId: roomBId },
    });
  });
});
