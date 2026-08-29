const { PrismaClient } = require('@prisma/client');
const crypto = require('crypto');
const prisma = new PrismaClient();

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
  return `${salt}:${hash}`;
}

async function main() {
  console.log('Start seeding...');

  // Delete all existing data to prevent duplicate primary keys on re-seeding
  await prisma.auditLog.deleteMany();
  await prisma.evaluation.deleteMany();
  await prisma.submission.deleteMany();
  await prisma.incident.deleteMany();
  await prisma.budgetExpense.deleteMany();
  await prisma.task.deleteMany();
  await prisma.checkIn.deleteMany();
  await prisma.participant.deleteMany();
  await prisma.session.deleteMany();
  await prisma.room.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();

  const passwordHash = hashPassword('password123');

  // 1. Seed Role Users
  const adminUser = await prisma.user.create({
    data: {
      email: 'admin@eventos.com',
      name: 'Super Admin User',
      role: 'SUPER_ADMIN',
      passwordHash,
    },
  });

  const managerUser = await prisma.user.create({
    data: {
      email: 'manager@eventos.com',
      name: 'Event Manager User',
      role: 'EVENT_MANAGER',
      passwordHash,
    },
  });

  const volunteerUser = await prisma.user.create({
    data: {
      email: 'volunteer@eventos.com',
      name: 'Volunteer User',
      role: 'VOLUNTEER',
      passwordHash,
    },
  });

  const judgeUser = await prisma.user.create({
    data: {
      email: 'judge@eventos.com',
      name: 'Judge User',
      role: 'JUDGE',
      passwordHash,
    },
  });

  const participantUser = await prisma.user.create({
    data: {
      email: 'participant@eventos.com',
      name: 'Participant User',
      role: 'PARTICIPANT',
      passwordHash,
    },
  });

  console.log('Seeded core role users.');

  // 2. Seed Event
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);

  const event = await prisma.event.create({
    data: {
      name: 'PromptWars National 2026',
      slug: 'promptwars-2026',
      description: 'The national championship for prompt engineering and agentic coding.',
      startDate: today,
      endDate: tomorrow,
      maxParticipants: 200,
      budgetAllocated: 50000,
      budgetSpent: 35000,
      status: 'REGISTRATION_OPEN',
    },
  });

  console.log(`Seeded event: ${event.name}`);

  // 3. Seed Rooms
  const roomA = await prisma.room.create({
    data: {
      eventId: event.id,
      name: 'Main Hall A',
      capacity: 150,
      location: 'Ground Floor, Building 1',
    },
  });

  const roomB = await prisma.room.create({
    data: {
      eventId: event.id,
      name: 'Seminar Room B',
      capacity: 100,
      location: 'Second Floor, Building 1',
    },
  });

  console.log('Seeded rooms.');

  // 4. Seed Sessions (including Room B overcapacity)
  const session1 = await prisma.session.create({
    data: {
      eventId: event.id,
      roomId: roomB.id,
      title: 'AI Workshop',
      speakerName: 'Dr. Jane Agent',
      startTime: new Date(today.getFullYear(), today.getMonth(), today.getDate(), 10, 0),
      endTime: new Date(today.getFullYear(), today.getMonth(), today.getDate(), 11, 30),
      expectedAttendance: 145, // Capacity is 100 -> CRITICAL OVERFLOW!
    },
  });

  const session2 = await prisma.session.create({
    data: {
      eventId: event.id,
      roomId: roomA.id,
      title: 'Keynote Address',
      speakerName: 'Sam Altman Jr.',
      startTime: new Date(today.getFullYear(), today.getMonth(), today.getDate(), 9, 0),
      endTime: new Date(today.getFullYear(), today.getMonth(), today.getDate(), 9, 45),
      expectedAttendance: 120, // Capacity is 150 -> Ok
    },
  });

  console.log('Seeded sessions.');

  // 5. Seed 10 registered attendees (represented by User + Participant models)
  const attendeesData = [
    { email: 'p1@eventos.com', name: 'Alice Smith' },
    { email: 'p2@eventos.com', name: 'Bob Johnson' },
    { email: 'p3@eventos.com', name: 'Charlie Brown' },
    { email: 'p4@eventos.com', name: 'David Lee' },
    { email: 'p5@eventos.com', name: 'Emma Watson' },
    { email: 'p6@eventos.com', name: 'Frank Miller' },
    { email: 'p7@eventos.com', name: 'Grace Hopper' },
    { email: 'p8@eventos.com', name: 'Heidi Klum' },
    { email: 'p9@eventos.com', name: 'Ivan Grozny' },
    { email: 'p10@eventos.com', name: 'Jack Reacher' },
  ];

  for (let i = 0; i < attendeesData.length; i++) {
    const data = attendeesData[i];
    const user = await prisma.user.create({
      data: {
        email: data.email,
        name: data.name,
        role: 'PARTICIPANT',
        passwordHash,
      },
    });

    const ticketCode = `TICKET-${1000 + i}`;
    const qrToken = `QR-TOKEN-${1000 + i}-SECURE`;
    
    // Check in some of them (e.g. first 3)
    const checkedIn = i < 3;
    const checkedInAt = checkedIn ? new Date() : null;

    const participant = await prisma.participant.create({
      data: {
        eventId: event.id,
        userId: user.id,
        ticketCode,
        qrToken,
        checkedIn,
        checkedInAt,
      },
    });

    if (checkedIn) {
      await prisma.checkIn.create({
        data: {
          participantId: participant.id,
          scannedById: volunteerUser.id,
          checkedInAt: checkedInAt,
        },
      });
    }
  }

  console.log('Seeded 10 participants.');

  // 6. Seed Tasks
  const overdueDeadline = new Date();
  overdueDeadline.setDate(today.getDate() - 1);
  const futureDeadline = new Date();
  futureDeadline.setDate(today.getDate() + 1);

  await prisma.task.create({
    data: {
      eventId: event.id,
      title: 'Setup registration desks',
      assigneeName: 'Volunteer User',
      priority: 'MEDIUM',
      status: 'DONE',
      deadline: overdueDeadline,
    },
  });

  await prisma.task.create({
    data: {
      eventId: event.id,
      title: 'Print QR badges',
      assigneeName: 'Volunteer User',
      priority: 'HIGH',
      status: 'TODO',
      deadline: overdueDeadline, // OVERDUE!
    },
  });

  await prisma.task.create({
    data: {
      eventId: event.id,
      title: 'Configure AV in Main Hall A',
      assigneeName: 'Event Manager User',
      priority: 'CRITICAL',
      status: 'IN_PROGRESS',
      deadline: futureDeadline,
    },
  });

  await prisma.task.create({
    data: {
      eventId: event.id,
      title: 'Prepare scoring rubrics',
      assigneeName: 'Judge User',
      priority: 'LOW',
      status: 'TODO',
      deadline: futureDeadline,
    },
  });

  console.log('Seeded tasks.');

  // 7. Seed Incidents
  await prisma.incident.create({
    data: {
      eventId: event.id,
      title: 'WiFi disconnected in Seminar Room B',
      severity: 'HIGH',
      category: 'NETWORK',
      status: 'OPEN',
      resolutionNotes: '',
    },
  });

  await prisma.incident.create({
    data: {
      eventId: event.id,
      title: 'Minor water leak near Main Hall A entrance',
      severity: 'LOW',
      category: 'OTHER',
      status: 'INVESTIGATING',
      resolutionNotes: '',
    },
  });

  console.log('Seeded incidents.');

  // 8. Seed Submissions
  const sub1 = await prisma.submission.create({
    data: {
      eventId: event.id,
      teamName: 'Alpha Devs',
      projectUrl: 'https://alpha-devs.vercel.app',
      repoUrl: 'https://github.com/alphadevs/eventos',
      totalScore: 0,
    },
  });

  const sub2 = await prisma.submission.create({
    data: {
      eventId: event.id,
      teamName: 'Prompt Kings',
      projectUrl: 'https://promptkings.vercel.app',
      repoUrl: 'https://github.com/promptkings/eventos',
      totalScore: 0,
    },
  });

  const sub3 = await prisma.submission.create({
    data: {
      eventId: event.id,
      teamName: 'Deep Thinkers',
      projectUrl: 'https://deepthinkers.vercel.app',
      repoUrl: 'https://github.com/deepthinkers/eventos',
      totalScore: 0,
    },
  });

  console.log('Seeded submissions.');

  // 9. Seed Budget Expenses
  await prisma.budgetExpense.create({
    data: {
      eventId: event.id,
      category: 'VENUE',
      plannedCost: 20000,
      actualCost: 20000,
      vendor: 'Convention Center Inc.',
      status: 'PAID',
    },
  });

  await prisma.budgetExpense.create({
    data: {
      eventId: event.id,
      category: 'FOOD',
      plannedCost: 10000,
      actualCost: 12000, // $2000 overrun!
      vendor: 'Delicious Catering',
      status: 'PAID',
    },
  });

  await prisma.budgetExpense.create({
    data: {
      eventId: event.id,
      category: 'EQUIPMENT',
      plannedCost: 5000,
      actualCost: 3000,
      vendor: 'AV Rentals',
      status: 'PENDING',
    },
  });

  console.log('Seeded expenses.');

  // 10. Audit Log
  await prisma.auditLog.create({
    data: {
      eventId: event.id,
      actorEmail: 'admin@eventos.com',
      action: 'INITIAL_SEED',
      details: 'Populated initial event, room, and session database records.',
    },
  });

  console.log('Seeding completed successfully!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
