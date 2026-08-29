'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function CommandCenterPage() {
  const [user, setUser] = useState<any>(null);
  const [events, setEvents] = useState<any[]>([]);
  const [activeEvent, setActiveEvent] = useState<any>(null);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // Check-in input
  const [ticketInput, setTicketInput] = useState('');
  const [checkInResult, setCheckInResult] = useState<{ success: boolean; message: string } | null>(null);
  const [checkInLoading, setCheckInLoading] = useState(false);

  // Copilot input
  const [copilotMessage, setCopilotMessage] = useState('');
  const [copilotHistory, setCopilotHistory] = useState<{ role: 'user' | 'assistant'; text: string; recommendation?: any; isDemoMode?: boolean }[]>([]);
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [executingActionId, setExecutingActionId] = useState<string | null>(null);

  const router = useRouter();

  // Load auth user and active event
  useEffect(() => {
    async function init() {
      try {
        const authRes = await fetch('/api/auth/me');
        if (!authRes.ok) {
          router.push('/');
          return;
        }
        const authData = await authRes.json();
        setUser(authData.user);

        const eventsRes = await fetch('/api/events');
        if (eventsRes.ok) {
          const eventsData = await eventsRes.json();
          setEvents(eventsData);
          if (eventsData.length > 0) {
            setActiveEvent(eventsData[0]);
          }
        }
      } catch (err) {
        console.error('Error during init:', err);
      }
    }
    init();
  }, [router]);

  // Load event dashboard data
  async function loadDashboard(eventId: string) {
    try {
      const res = await fetch(`/api/events/${eventId}/dashboard`);
      if (res.ok) {
        const dashboardData = await res.json();
        setData(dashboardData);
      }
    } catch (err) {
      console.error('Error loading dashboard:', err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (activeEvent) {
      loadDashboard(activeEvent.id);
    }
  }, [activeEvent]);

  // Handle Logout
  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/');
  }

  // Handle Check-in submit
  async function handleCheckIn(e: React.FormEvent) {
    e.preventDefault();
    if (!ticketInput.trim() || !activeEvent) return;

    setCheckInLoading(true);
    setCheckInResult(null);

    try {
      const codeOrToken = ticketInput.trim();
      const payload: any = {};
      if (codeOrToken.startsWith('TICKET-')) {
        payload.ticketCode = codeOrToken;
      } else {
        payload.qrToken = codeOrToken;
      }

      const res = await fetch(`/api/events/${activeEvent.id}/check-in`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const resData = await res.json();

      if (res.ok) {
        setCheckInResult({ success: true, message: resData.message });
        setTicketInput('');
        loadDashboard(activeEvent.id); // Refresh dashboard stats
      } else {
        setCheckInResult({ success: false, message: resData.error || 'Check-in failed' });
      }
    } catch (err: any) {
      setCheckInResult({ success: false, message: err.message || 'Error occurred' });
    } finally {
      setCheckInLoading(false);
    }
  }

  // Send message to Copilot
  async function handleSendCopilot(e: React.FormEvent) {
    e.preventDefault();
    if (!copilotMessage.trim() || !activeEvent) return;

    const userText = copilotMessage.trim();
    setCopilotHistory(prev => [...prev, { role: 'user', text: userText }]);
    setCopilotMessage('');
    setCopilotLoading(true);

    try {
      const res = await fetch(`/api/events/${activeEvent.id}/copilot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: userText }),
      });

      const resData = await res.json();

      if (res.ok) {
        setCopilotHistory(prev => [
          ...prev,
          {
            role: 'assistant',
            text: resData.answer,
            recommendation: resData.recommendation,
            isDemoMode: resData.isDemoMode,
          },
        ]);
      } else {
        setCopilotHistory(prev => [
          ...prev,
          {
            role: 'assistant',
            text: `Error: ${resData.error || 'Failed to get response'}`,
          },
        ]);
      }
    } catch (err: any) {
      setCopilotHistory(prev => [
        ...prev,
        {
          role: 'assistant',
          text: `Connection Error: ${err.message || 'Failed to connect'}`,
        },
      ]);
    } finally {
      setCopilotLoading(false);
    }
  }

  // Execute AI action
  async function handleExecuteAction(recommendation: any) {
    if (!activeEvent) return;

    setExecutingActionId(recommendation.payload.sessionId);

    try {
      const res = await fetch(`/api/events/${activeEvent.id}/copilot/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actionType: recommendation.actionType,
          payload: recommendation.payload,
        }),
      });

      const resData = await res.json();

      if (res.ok) {
        // Add success log locally in copilot chat
        setCopilotHistory(prev => [
          ...prev,
          {
            role: 'assistant',
            text: `✅ Action executed successfully: ${resData.message}`,
          },
        ]);
        loadDashboard(activeEvent.id); // Reload updated rooms & conflict list
      } else {
        setCopilotHistory(prev => [
          ...prev,
          {
            role: 'assistant',
            text: `❌ Execution Failed: ${resData.error || 'Mutation rejected by server'}`,
          },
        ]);
      }
    } catch (err: any) {
      setCopilotHistory(prev => [
        ...prev,
        {
          role: 'assistant',
          text: `❌ Network error during execution: ${err.message}`,
        },
      ]);
    } finally {
      setExecutingActionId(null);
    }
  }

  if (loading || !user || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-950 text-zinc-400 font-sans">
        <div className="flex flex-col items-center space-y-4">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-violet-600 border-t-transparent"></div>
          <p className="text-sm font-medium">Loading command center state...</p>
        </div>
      </div>
    );
  }

  // Derived KPI metrics
  const remainingBudget = data.event.budgetAllocated - data.event.budgetSpent;
  const overdueTasksCount = data.tasks.filter((t: any) => t.status !== 'DONE' && new Date(t.deadline).getTime() < Date.now()).length;

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 font-sans flex flex-col">
      {/* Header */}
      <header className="border-b border-zinc-800 bg-zinc-900/40 px-6 py-4 backdrop-blur-md sticky top-0 z-30">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center space-x-3">
              <span className="text-xl font-bold tracking-tight text-white">EVENTOS</span>
              <span className="rounded-full bg-violet-600/10 px-2.5 py-0.5 text-xs font-semibold text-violet-400 border border-violet-500/20">
                Command Console
              </span>
            </div>
            <h1 className="text-sm text-zinc-400 mt-1">{activeEvent?.name}</h1>
          </div>

          <div className="flex items-center space-x-4 ml-auto md:ml-0">
            <div className="text-right">
              <div className="text-sm font-semibold text-white">{user.name}</div>
              <div className="text-xs text-zinc-500 flex items-center space-x-1 justify-end">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 inline-block"></span>
                <span>{user.role}</span>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="rounded-lg border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      {/* Main Grid */}
      <div className="flex-1 p-6 grid grid-cols-1 xl:grid-cols-4 gap-6">
        
        {/* Left 3 columns: Statistics, Rooms, Tasks, check-in */}
        <div className="xl:col-span-3 space-y-6">
          
          {/* KPI Dashboard */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/30 p-5">
              <div className="text-xs font-medium text-zinc-500 uppercase tracking-wider">Attendance</div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="text-2xl font-bold text-white">{data.stats.checkInRate}%</span>
                <span className="text-xs text-zinc-400">
                  {data.stats.checkedInParticipants} / {data.stats.totalParticipants} checked in
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-900/30 p-5">
              <div className="text-xs font-medium text-zinc-500 uppercase tracking-wider">Remaining Budget</div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className={`text-2xl font-bold ${remainingBudget < 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                  ${remainingBudget.toLocaleString()}
                </span>
                <span className="text-xs text-zinc-400">
                  spent ${data.event.budgetSpent.toLocaleString()}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-900/30 p-5">
              <div className="text-xs font-medium text-zinc-500 uppercase tracking-wider">Overdue Tasks</div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className={`text-2xl font-bold ${overdueTasksCount > 0 ? 'text-amber-400' : 'text-zinc-300'}`}>
                  {overdueTasksCount}
                </span>
                <span className="text-xs text-zinc-400">
                  total {data.tasks.length} tasks
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-900/30 p-5">
              <div className="text-xs font-medium text-zinc-500 uppercase tracking-wider">Active Incidents</div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className={`text-2xl font-bold ${data.incidents.filter((i: any) => i.status !== 'RESOLVED').length > 0 ? 'text-rose-400' : 'text-zinc-300'}`}>
                  {data.incidents.filter((i: any) => i.status !== 'RESOLVED').length}
                </span>
                <span className="text-xs text-zinc-400">
                  {data.incidents.length} logged
                </span>
              </div>
            </div>
          </div>

          {/* Dynamic Conflict Alerts */}
          {data.conflicts.length > 0 && (
            <div className="rounded-xl border border-red-500/20 bg-red-950/20 p-5 space-y-3">
              <h3 className="text-sm font-bold text-red-400 flex items-center space-x-2">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500"></span>
                </span>
                <span>Critical Operational Warnings Detected</span>
              </h3>
              <div className="space-y-2">
                {data.conflicts.map((alert: any) => (
                  <div key={alert.id} className="text-sm text-zinc-300 border-l-2 border-red-500 pl-3 py-1 flex flex-col md:flex-row md:items-center md:justify-between gap-2">
                    <div>
                      <span className="font-semibold text-white block md:inline mr-2">{alert.title}</span>
                      <span>{alert.description}</span>
                    </div>
                    <span className="self-start md:self-auto rounded bg-red-500/10 px-2 py-0.5 text-xs font-medium text-red-400 border border-red-500/20">
                      {alert.severity}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Grid Layout: Rooms (Digital Twin) & Check-in Panel */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            
            {/* Rooms Digital Twin / Capacity status */}
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/30 p-5 space-y-4">
              <h3 className="text-sm font-bold text-zinc-400 uppercase tracking-wider flex items-center space-x-2">
                <svg className="h-4 w-4 text-violet-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"></path>
                </svg>
                <span>Venue Occupancy (Digital Twin)</span>
              </h3>

              <div className="space-y-4">
                {data.rooms.map((room: any) => {
                  // Find sessions in this room
                  const roomSessions = data.sessions.filter((s: any) => s.roomId === room.id);
                  const activeSession = roomSessions[0]; // Seeded session
                  
                  const expected = activeSession ? activeSession.expectedAttendance : 0;
                  const percent = Math.min(Math.round((expected / room.capacity) * 100), 150);
                  const isOverflow = expected > room.capacity;

                  return (
                    <div key={room.id} className="rounded-lg border border-zinc-800/80 bg-zinc-950/40 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <h4 className="font-semibold text-white text-sm">{room.name}</h4>
                          <span className="text-xs text-zinc-500">{room.location}</span>
                        </div>
                        <span className={`text-xs px-2 py-0.5 rounded font-medium ${isOverflow ? 'bg-red-500/10 text-red-400 border border-red-500/20' : 'bg-zinc-800 text-zinc-400'}`}>
                          Cap: {room.capacity}
                        </span>
                      </div>

                      {activeSession ? (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-zinc-300 font-medium">Session: "{activeSession.title}"</span>
                            <span className={isOverflow ? 'text-red-400 font-semibold' : 'text-zinc-400'}>
                              {expected} expected
                            </span>
                          </div>
                          
                          {/* Progress bar */}
                          <div className="h-2 w-full rounded-full bg-zinc-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${isOverflow ? 'bg-red-500' : percent > 80 ? 'bg-amber-500' : 'bg-violet-600'}`}
                              style={{ width: `${percent}%` }}
                            ></div>
                          </div>

                          {isOverflow && (
                            <div className="text-[10px] text-red-400 font-semibold flex items-center space-x-1">
                              <span className="h-1 w-1 bg-red-400 rounded-full animate-ping"></span>
                              <span>OVERCAPACITY WARNING: +{expected - room.capacity} attendees</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="text-xs text-zinc-500 italic">No active session</div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Volunteer Check-in Simulator */}
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/30 p-5 space-y-4 flex flex-col justify-between">
              <div className="space-y-4">
                <h3 className="text-sm font-bold text-zinc-400 uppercase tracking-wider flex items-center space-x-2">
                  <svg className="h-4 w-4 text-violet-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z"></path>
                  </svg>
                  <span>QR Ticket Check-In (Scanner Simulator)</span>
                </h3>

                <p className="text-xs text-zinc-500">
                  Scan simulation: Input Ticket IDs like <code className="bg-zinc-950 px-1 py-0.5 rounded text-zinc-300">TICKET-1003</code> (checked in) or <code className="bg-zinc-950 px-1 py-0.5 rounded text-zinc-300">TICKET-1004</code> (not checked in).
                </p>

                <form onSubmit={handleCheckIn} className="space-y-3">
                  <div>
                    <label htmlFor="ticket-id" className="block text-xs font-semibold text-zinc-500 uppercase mb-1">Ticket ID or QR Secure Token</label>
                    <input
                      id="ticket-id"
                      type="text"
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-600 focus:border-violet-500 focus:outline-none"
                      placeholder="e.g. TICKET-1004"
                      value={ticketInput}
                      onChange={(e) => setTicketInput(e.target.value)}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={checkInLoading || !ticketInput.trim()}
                    className="w-full rounded-lg bg-violet-600 px-4 py-2.5 text-xs font-bold hover:bg-violet-500 disabled:opacity-50 transition-colors"
                  >
                    {checkInLoading ? 'Scanning...' : 'Verify & Check In'}
                  </button>
                </form>
              </div>

              {checkInResult && (
                <div className={`mt-4 rounded-lg border p-4 text-xs ${checkInResult.success ? 'border-emerald-500/20 bg-emerald-950/20 text-emerald-400' : 'border-red-500/20 bg-red-950/20 text-red-400'}`}>
                  <div className="flex items-center space-x-2">
                    {checkInResult.success ? (
                      <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                      </svg>
                    ) : (
                      <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path>
                      </svg>
                    )}
                    <span className="font-medium">{checkInResult.message}</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Tasks Kanban Board */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/30 p-5 space-y-4">
            <h3 className="text-sm font-bold text-zinc-400 uppercase tracking-wider flex items-center space-x-2">
              <svg className="h-4 w-4 text-violet-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01"></path>
              </svg>
              <span>Task & Volunteer Management</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {['TODO', 'IN_PROGRESS', 'DONE'].map((col) => {
                const colTasks = data.tasks.filter((t: any) => t.status === col);
                return (
                  <div key={col} className="rounded-lg bg-zinc-950/40 p-4 space-y-3 min-h-[150px] md:col-span-1 border border-zinc-900">
                    <div className="flex items-center justify-between border-b border-zinc-800/80 pb-2">
                      <span className="text-xs font-bold text-zinc-400">{col}</span>
                      <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-400">{colTasks.length}</span>
                    </div>

                    <div className="space-y-2">
                      {colTasks.map((task: any) => {
                        const isOverdue = col !== 'DONE' && new Date(task.deadline).getTime() < Date.now();
                        return (
                          <div key={task.id} className="rounded border border-zinc-800 bg-zinc-900/50 p-3 space-y-2">
                            <h4 className="text-xs font-semibold text-white">{task.title}</h4>
                            <div className="flex items-center justify-between text-[10px] text-zinc-500">
                              <span>Assignee: {task.assigneeName}</span>
                              <span className={`px-1.5 py-0.5 rounded font-bold ${task.priority === 'CRITICAL' ? 'bg-red-500/10 text-red-400 border border-red-500/20' : task.priority === 'HIGH' ? 'bg-amber-500/10 text-amber-400' : 'bg-zinc-800 text-zinc-400'}`}>
                                {task.priority}
                              </span>
                            </div>
                            {isOverdue && (
                              <div className="text-[10px] font-semibold text-amber-400 flex items-center space-x-1">
                                <span>⚠️ OVERDUE</span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                      {colTasks.length === 0 && (
                        <div className="text-xs text-zinc-600 text-center py-4 italic">Empty</div>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Incidents Column */}
              <div className="rounded-lg bg-zinc-950/40 p-4 space-y-3 min-h-[150px] md:col-span-1 border border-zinc-900 border-red-950/20">
                <div className="flex items-center justify-between border-b border-zinc-800/80 pb-2">
                  <span className="text-xs font-bold text-red-400">ACTIVE INCIDENTS</span>
                  <span className="rounded-full bg-red-950/50 px-2 py-0.5 text-[10px] text-red-400">{data.incidents.filter((i: any) => i.status !== 'RESOLVED').length}</span>
                </div>

                <div className="space-y-2">
                  {data.incidents.map((incident: any) => (
                    <div key={incident.id} className="rounded border border-red-950/30 bg-red-950/5 p-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-semibold text-white">{incident.title}</h4>
                        <span className="rounded bg-red-500/10 px-1 py-0.2 text-[9px] font-medium text-red-400">
                          {incident.severity}
                        </span>
                      </div>
                      <div className="text-[9px] text-zinc-500 flex justify-between">
                        <span>Cat: {incident.category}</span>
                        <span className="text-amber-400 font-semibold">{incident.status}</span>
                      </div>
                    </div>
                  ))}
                  {data.incidents.length === 0 && (
                    <div className="text-xs text-zinc-600 text-center py-4 italic">None logged</div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Audit Logs list */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/30 p-5 space-y-4">
            <h3 className="text-sm font-bold text-zinc-400 uppercase tracking-wider flex items-center space-x-2">
              <svg className="h-4 w-4 text-violet-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"></path>
              </svg>
              <span>Live Audit Log</span>
            </h3>

            <div className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950/40">
              <table className="min-w-full divide-y divide-zinc-800/80 text-left text-xs">
                <thead className="bg-zinc-900/50 text-zinc-400 font-bold uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/50 text-zinc-300">
                  {data.auditLogs.map((log: any) => (
                    <tr key={log.id} className="hover:bg-zinc-900/30">
                      <td className="px-4 py-3 whitespace-nowrap text-zinc-500">
                        {new Date(log.timestamp).toLocaleTimeString()}
                      </td>
                      <td className="px-4 py-3 font-medium text-white">{log.actorEmail}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="rounded bg-violet-600/10 px-2 py-0.5 text-[10px] font-medium text-violet-400 border border-violet-500/20">
                          {log.action}
                        </span>
                      </td>
                      <td className="px-4 py-3">{log.details}</td>
                    </tr>
                  ))}
                  {data.auditLogs.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-zinc-500 italic">No logs recorded yet.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

        </div>

        {/* Right 1 column: Gemini Event Copilot panel */}
        <div className="xl:col-span-1 rounded-xl border border-zinc-800 bg-zinc-900/30 p-5 flex flex-col justify-between h-[calc(100vh-140px)] min-h-[500px] sticky top-[100px]">
          <div className="flex flex-col space-y-4 flex-grow overflow-hidden">
            <div className="flex items-center justify-between border-b border-zinc-800/80 pb-3">
              <h3 className="text-sm font-bold text-zinc-300 uppercase tracking-wider flex items-center space-x-2">
                <svg className="h-5 w-5 text-violet-400 animate-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"></path>
                </svg>
                <span>AI Event Copilot</span>
              </h3>
            </div>

            {/* Chat History */}
            <div className="flex-grow overflow-y-auto space-y-4 pr-1 text-xs">
              <div className="rounded-lg bg-violet-600/5 p-4 border border-violet-500/10 text-zinc-300 space-y-1">
                <p className="font-semibold text-white">Ask Gemini anything about your event:</p>
                <ul className="list-disc pl-4 text-zinc-400 space-y-1 mt-1">
                  <li>"What problems do we have right now?"</li>
                  <li>"Why is room B overflowing?"</li>
                  <li>"How is our budget utilization?"</li>
                </ul>
              </div>

              {copilotHistory.map((item, idx) => (
                <div key={idx} className={`space-y-2 ${item.role === 'user' ? 'text-right' : 'text-left'}`}>
                  <div className={`inline-block rounded-lg px-3.5 py-2.5 max-w-[85%] text-left ${item.role === 'user' ? 'bg-violet-600 text-white' : 'bg-zinc-950/80 border border-zinc-800 text-zinc-300'}`}>
                    {item.role === 'assistant' && item.isDemoMode && (
                      <span className="block text-[8px] font-bold uppercase tracking-wider text-amber-400 mb-1">
                        Demo AI Mode
                      </span>
                    )}
                    <p className="whitespace-pre-line leading-relaxed">{item.text}</p>
                  </div>

                  {/* Recommendation Card */}
                  {item.recommendation && item.recommendation.actionType !== 'NONE' && (
                    <div className="border border-violet-500/20 bg-violet-950/10 rounded-lg p-4 space-y-3 mt-2 text-left">
                      <div className="flex items-center space-x-2">
                        <span className="relative flex h-2 w-2">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-violet-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-violet-500"></span>
                        </span>
                        <span className="font-bold text-violet-400">AI Proposed Correction Action</span>
                      </div>
                      <p className="text-zinc-300 font-semibold">{item.recommendation.description}</p>
                      
                      <button
                        onClick={() => handleExecuteAction(item.recommendation)}
                        disabled={executingActionId === item.recommendation.payload.sessionId}
                        className="w-full flex justify-center items-center rounded bg-violet-600 hover:bg-violet-500 px-3 py-2 text-xs font-bold text-white transition-colors disabled:opacity-50"
                      >
                        {executingActionId === item.recommendation.payload.sessionId ? (
                          <span className="flex items-center space-x-1">
                            <span className="h-3 w-3 animate-spin rounded-full border-2 border-white border-t-transparent inline-block"></span>
                            <span>Executing Action...</span>
                          </span>
                        ) : (
                          'Approve & Execute Action'
                        )}
                      </button>
                    </div>
                  )}
                </div>
              ))}

              {copilotLoading && (
                <div className="text-left">
                  <div className="inline-block rounded-lg px-3.5 py-2.5 bg-zinc-950/80 border border-zinc-800 text-zinc-500 flex items-center space-x-2">
                    <span className="h-3 w-3 animate-spin rounded-full border-2 border-zinc-500 border-t-transparent"></span>
                    <span>AI Copilot analyzing state...</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Input Box */}
          <form onSubmit={handleSendCopilot} className="mt-4 pt-3 border-t border-zinc-800/80">
            <div className="flex gap-2">
              <input
                type="text"
                disabled={copilotLoading}
                className="flex-grow rounded-lg border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-xs text-zinc-100 placeholder-zinc-600 focus:border-violet-500 focus:outline-none"
                placeholder="Ask about overcrowding..."
                value={copilotMessage}
                onChange={(e) => setCopilotMessage(e.target.value)}
              />
              <button
                type="submit"
                disabled={copilotLoading || !copilotMessage.trim()}
                className="rounded-lg bg-violet-600 hover:bg-violet-500 p-2.5 text-white disabled:opacity-50 transition-colors"
              >
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 19l9-2-9-18-9 18 9-2zm0 0v-8"></path>
                </svg>
              </button>
            </div>
          </form>

        </div>

      </div>
    </div>
  );
}
