/**
 * check-testcases.js — quick diagnostic to verify inlineInput is stored correctly
 */
"use strict";
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const problems = await prisma.problem.findMany({
    where: { isPublished: true },
    select: { id: true, slug: true, title: true },
  });

  for (const p of problems) {
    const tcs = await prisma.testCase.findMany({
      where: { problemId: p.id },
      orderBy: { orderIndex: 'asc' },
    });

    console.log(`\n📝 ${p.title} (${tcs.length} test cases)`);
    for (const tc of tcs) {
      const hasInput  = tc.inlineInput  != null;
      const hasOutput = tc.inlineOutput != null;
      const inputPreview = tc.inlineInput?.substring(0, 40).replace(/\n/g, '\\n') ?? 'NULL';
      console.log(`  TC${tc.orderIndex}: input=${hasInput ? `"${inputPreview}"` : 'NULL'} output=${hasOutput ? `"${tc.inlineOutput}"` : 'NULL'}`);
    }
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
