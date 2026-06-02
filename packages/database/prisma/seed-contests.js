/**
 * seed-contests.js — creates 3 demo contests using existing problems
 * Run: node prisma/seed-contests.js
 */
"use strict";
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const now = new Date();

  // Fetch all published problems
  const problems = await prisma.problem.findMany({
    where:   { isPublished: true },
    orderBy: { createdAt: 'asc' },
    select:  { id: true, slug: true, title: true, difficulty: true },
  });

  if (problems.length < 3) {
    console.error('Need at least 3 published problems. Run add-problems.js first.');
    return;
  }

  const contests = [
    {
      slug:        'weekly-contest-149',
      title:       'Weekly Contest 149',
      description: 'Classic weekly programming contest. 4 problems, 90 minutes.',
      style:       'ICPC',
      isRated:     true,
      isPublic:    true,
      // Ended 5 days ago
      startsAt:    new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000),
      endsAt:      new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000 + 90 * 60 * 1000),
      problems:    [problems[0], problems[1], problems[2]].map((p, i) => ({
        problem:    p,
        label:      String.fromCharCode(65 + i), // A, B, C
        orderIndex: i,
        scoreValue: (i + 1) * 100,
      })),
    },
    {
      slug:        'weekly-contest-150',
      title:       'Weekly Contest 150',
      description: 'Weekly rated contest. Solve problems as fast as you can!',
      style:       'ICPC',
      isRated:     true,
      isPublic:    true,
      // Ongoing: started 20 min ago, ends in 70 min
      startsAt:    new Date(now.getTime() - 20 * 60 * 1000),
      endsAt:      new Date(now.getTime() + 70 * 60 * 1000),
      problems:    [problems[0], problems[2], problems[4] ?? problems[1]].map((p, i) => ({
        problem:    p,
        label:      String.fromCharCode(65 + i),
        orderIndex: i,
        scoreValue: (i + 1) * 100,
      })),
    },
    {
      slug:        'biweekly-contest-85',
      title:       'Biweekly Contest 85',
      description: 'Biweekly contest featuring arrays, strings and dynamic programming.',
      style:       'ICPC',
      isRated:     true,
      isPublic:    true,
      // Upcoming: starts in 2 days
      startsAt:    new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000),
      endsAt:      new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000 + 90 * 60 * 1000),
      problems:    problems.slice(0, Math.min(4, problems.length)).map((p, i) => ({
        problem:    p,
        label:      String.fromCharCode(65 + i),
        orderIndex: i,
        scoreValue: (i + 1) * 100,
      })),
    },
  ];

  for (const c of contests) {
    const { problems: cProblems, ...contestData } = c;

    // Upsert contest
    const contest = await prisma.contest.upsert({
      where:  { slug: c.slug },
      update: { ...contestData },
      create: { ...contestData },
    });

    console.log(`\n🏆 ${contest.title} (${contest.slug})`);

    // Link problems
    for (const cp of cProblems) {
      await prisma.contestProblem.upsert({
        where:  { contestId_problemId: { contestId: contest.id, problemId: cp.problem.id } },
        update: { label: cp.label, orderIndex: cp.orderIndex, scoreValue: cp.scoreValue },
        create: {
          contestId:  contest.id,
          problemId:  cp.problem.id,
          label:      cp.label,
          orderIndex: cp.orderIndex,
          scoreValue: cp.scoreValue,
        },
      });
      console.log(`   ${cp.label}. ${cp.problem.title} (${cp.scoreValue} pts)`);
    }

    // Add some fake participants for the ended contest
    if (c.slug === 'weekly-contest-149') {
      const fakeUsers = await prisma.user.findMany({ take: 5 });
      for (let i = 0; i < fakeUsers.length; i++) {
        await prisma.contestParticipant.upsert({
          where:  { contestId_userId: { contestId: contest.id, userId: fakeUsers[i].id } },
          update: {},
          create: {
            contestId:     contest.id,
            userId:        fakeUsers[i].id,
            totalScore:    Math.floor(Math.random() * 3) + 1,
            penaltyMinutes: Math.floor(Math.random() * 60) + 5,
            currentRank:   i + 1,
          },
        });
      }
      console.log(`   👥 Added ${fakeUsers.length} participants`);
    }
  }

  console.log('\n✅ Contest seed complete!');
}

main().catch(console.error).finally(() => prisma.$disconnect());
