import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '../../../../../../lib/auth';
import { executeCopilotAction } from '../../../../../../lib/services/ai-copilot';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Server-side authorization check: Only managers/admins can execute mutations
    if (session.role !== 'SUPER_ADMIN' && session.role !== 'EVENT_MANAGER') {
      return NextResponse.json({ error: 'Forbidden: Insufficient permissions' }, { status: 403 });
    }

    const { id: eventId } = await params;
    const { actionType, payload } = await req.json();

    if (!actionType || !payload) {
      return NextResponse.json({ error: 'Missing actionType or payload' }, { status: 400 });
    }

    const result = await executeCopilotAction(eventId, actionType, payload, session.email);
    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
