import { GoogleGenerativeAI } from '@google/generative-ai';
import { db } from '../db';
import { detectEventConflicts } from './conflict';

export interface CopilotResponse {
  answer: string;
  isDemoMode: boolean;
  recommendation: {
    actionType: 'MOVE_SESSION' | 'RESOLVE_INCIDENT' | 'NONE';
    payload: any;
    description: string;
  } | null;
}

export async function askCopilot(
  eventId: string,
  userMessage: string,
  actorEmail: string
): Promise<CopilotResponse> {
  const apiKey = process.env.GEMINI_API_KEY;
  const isDemoMode = !apiKey;

  // Gather actual context from the database
  const conflicts = await detectEventConflicts(eventId);
  const rooms = await db.room.findMany({ where: { eventId } });
  const sessions = await db.session.findMany({
    where: { eventId },
    include: { room: true },
  });
  const incidents = await db.incident.findMany({ where: { eventId, status: 'OPEN' } });
  const budget = await db.event.findUnique({
    where: { id: eventId },
    select: { budgetAllocated: true, budgetSpent: true },
  });

  const contextData = {
    eventState: {
      rooms,
      sessions: sessions.map(s => ({
        id: s.id,
        title: s.title,
        roomName: s.room.name,
        roomId: s.roomId,
        startTime: s.startTime,
        endTime: s.endTime,
        expectedAttendance: s.expectedAttendance,
        roomCapacity: s.room.capacity,
      })),
      conflicts,
      incidents,
      budget,
    },
  };

  if (isDemoMode) {
    // Deterministic Rule Engine for Developer Demo Mode
    const normalizedMsg = userMessage.toLowerCase();
    
    // Look for overcrowding/conflict queries
    if (
      normalizedMsg.includes('conflict') ||
      normalizedMsg.includes('problem') ||
      normalizedMsg.includes('room b') ||
      normalizedMsg.includes('overflow') ||
      normalizedMsg.includes('overcapacity') ||
      normalizedMsg.includes('overcrowd')
    ) {
      // Find the overcapacity session
      const overflowSession = sessions.find(s => s.expectedAttendance > s.room.capacity);
      if (overflowSession) {
        // Find a room that has enough capacity and no conflict during s.startTime / s.endTime
        const suitableRoom = rooms.find(r => {
          if (r.id === overflowSession.roomId) return false;
          if (r.capacity < overflowSession.expectedAttendance) return false;
          
          // Check if this room has any sessions overlapping with overflowSession
          const hasOverlap = sessions.some(s => {
            if (s.roomId !== r.id) return false;
            const start1 = new Date(s.startTime).getTime();
            const end1 = new Date(s.endTime).getTime();
            const start2 = new Date(overflowSession.startTime).getTime();
            const end2 = new Date(overflowSession.endTime).getTime();
            return start1 < end2 && start2 < end1;
          });
          
          return !hasOverlap;
        });

        if (suitableRoom) {
          return {
            isDemoMode: true,
            answer: `I detected a critical room overcapacity conflict for the session "${overflowSession.title}" in room ${overflowSession.room.name}. The expected attendance is ${overflowSession.expectedAttendance}, which exceeds the room capacity of ${overflowSession.room.capacity}. 

To resolve this issue, I recommend moving this session to ${suitableRoom.name}, which has a capacity of ${suitableRoom.capacity} and has no schedule conflicts during this time slot.`,
            recommendation: {
              actionType: 'MOVE_SESSION',
              payload: {
                sessionId: overflowSession.id,
                sessionTitle: overflowSession.title,
                fromRoomId: overflowSession.roomId,
                fromRoomName: overflowSession.room.name,
                toRoomId: suitableRoom.id,
                toRoomName: suitableRoom.name,
              },
              description: `Move "${overflowSession.title}" from ${overflowSession.room.name} to ${suitableRoom.name}`,
            },
          };
        }
      }
    }

    // Default Demo response
    return {
      isDemoMode: true,
      answer: `Hello! I am in Demo AI Mode. I have analyzed your event:
- Rooms: ${rooms.length}
- Sessions: ${sessions.length}
- Unresolved Conflicts: ${conflicts.length}
- Active Incidents: ${incidents.length}
- Budget: $${budget?.budgetSpent} / $${budget?.budgetAllocated}

Ask me about room overcapacity conflicts or schedule issues, and I will recommend a corrective action.`,
      recommendation: null,
    };
  }

  // Real Gemini API Execution
  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: 'gemini-1.5-flash',
      generationConfig: { responseMimeType: 'application/json' },
    });

    const prompt = `
You are the AI Event Operations Copilot for the event command center.
Analyze the following event data and answer the user's message:
${JSON.stringify(contextData)}

User Message: "${userMessage}"

You must respond in valid JSON format matching this schema:
{
  "answer": "Your detailed markdown-formatted answer explaining the situations, conflicts, or status.",
  "recommendation": {
    "actionType": "MOVE_SESSION" | "RESOLVE_INCIDENT" | "NONE",
    "payload": {
       // if MOVE_SESSION: { sessionId: "string", sessionTitle: "string", fromRoomId: "string", toRoomId: "string", toRoomName: "string" }
       // if RESOLVE_INCIDENT: { incidentId: "string" }
    },
    "description": "Short action description text for the button"
  } | null
}

Guidelines:
1. Ground your answers strictly in the provided event data.
2. If there are conflicts (capacity overflows or time overlaps), recommend a corrective action (e.g. moving a session to an empty/larger room).
3. If no action is needed or possible, set recommendation to null.
`;

    const result = await model.generateContent(prompt);
    const text = result.response.text();
    const parsed = JSON.parse(text);

    return {
      isDemoMode: false,
      answer: parsed.answer,
      recommendation: parsed.recommendation || null,
    };
  } catch (error: any) {
    console.error('Error calling Gemini API:', error);
    return {
      isDemoMode: false,
      answer: `Error connecting to Gemini: ${error.message || error}. Falling back to standard rules.`,
      recommendation: null,
    };
  }
}

// Executes mutations recommended by Gemini, including DB checks and Audit logging
export async function executeCopilotAction(
  eventId: string,
  actionType: string,
  payload: any,
  actorEmail: string
): Promise<{ success: boolean; message: string }> {
  if (actionType === 'MOVE_SESSION') {
    const { sessionId, toRoomId } = payload;
    
    // Server-side validation
    const session = await db.session.findUnique({
      where: { id: sessionId },
      include: { room: true },
    });

    if (!session || session.eventId !== eventId) {
      throw new Error('Session not found or belongs to another event');
    }

    const targetRoom = await db.room.findUnique({
      where: { id: toRoomId },
    });

    if (!targetRoom || targetRoom.eventId !== eventId) {
      throw new Error('Target room not found');
    }

    // Business-rule validation: check target room capacity vs expected attendance
    if (session.expectedAttendance > targetRoom.capacity) {
      throw new Error(`Target room capacity (${targetRoom.capacity}) is too small for expected attendance (${session.expectedAttendance})`);
    }

    // Perform database mutation
    await db.$transaction([
      db.session.update({
        where: { id: sessionId },
        data: { roomId: toRoomId },
      }),
      db.auditLog.create({
        data: {
          eventId,
          actorEmail,
          action: 'MOVE_SESSION',
          details: `Moved session "${session.title}" from room "${session.room.name}" to "${targetRoom.name}" via AI recommendation`,
        },
      }),
    ]);

    return {
      success: true,
      message: `Session "${session.title}" successfully moved to ${targetRoom.name}.`,
    };
  }

  throw new Error('Unsupported copilot action type');
}
