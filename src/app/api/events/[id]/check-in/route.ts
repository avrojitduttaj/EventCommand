import { NextRequest, NextResponse } from 'next/server';
import { db } from '../../../../../lib/db';
import { getSession } from '../../../../../lib/auth';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Role check: Only SUPER_ADMIN, EVENT_MANAGER, VOLUNTEER can perform check-ins
    const allowedRoles = ['SUPER_ADMIN', 'EVENT_MANAGER', 'VOLUNTEER'];
    if (!allowedRoles.includes(session.role)) {
      return NextResponse.json({ error: 'Forbidden: Insufficient permissions' }, { status: 403 });
    }

    const { id: eventId } = await params;
    const { ticketCode, qrToken } = await req.json();

    if (!ticketCode && !qrToken) {
      return NextResponse.json({ error: 'Ticket Code or QR Token is required' }, { status: 400 });
    }

    // Find the participant
    const participant = await db.participant.findFirst({
      where: {
        eventId,
        OR: [
          ticketCode ? { ticketCode } : undefined,
          qrToken ? { qrToken } : undefined,
        ].filter(Boolean) as any,
      },
      include: {
        user: true,
        checkIn: true,
      },
    });

    if (!participant) {
      return NextResponse.json({ error: 'Participant ticket not found' }, { status: 404 });
    }

    // Enforce duplicate check-in prevention (Application Logic level)
    if (participant.checkedIn || participant.checkIn) {
      return NextResponse.json({ error: 'Participant already checked in' }, { status: 400 });
    }

    const now = new Date();

    // Enforce check-in within database transaction to guarantee unique constraint compliance
    try {
      await db.$transaction([
        db.participant.update({
          where: { id: participant.id },
          data: {
            checkedIn: true,
            checkedInAt: now,
          },
        }),
        db.checkIn.create({
          data: {
            participantId: participant.id,
            scannedById: session.userId,
            checkedInAt: now,
          },
        }),
        db.auditLog.create({
          data: {
            eventId,
            actorEmail: session.email,
            action: 'CHECK_IN',
            details: `Checked in participant "${participant.user.name}" (${participant.user.email}) via ticket code "${participant.ticketCode}"`,
          },
        }),
      ]);

      const updatedParticipant = await db.participant.findUnique({
        where: { id: participant.id },
        include: { user: true },
      });

      return NextResponse.json({
        success: true,
        message: `Successfully checked in ${participant.user.name}.`,
        participant: updatedParticipant,
      });
    } catch (dbError: any) {
      // In case of unique constraint failure at database level
      if (dbError.code === 'P2002') {
        return NextResponse.json({ error: 'Duplicate check-in detected at database level' }, { status: 400 });
      }
      throw dbError;
    }
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
