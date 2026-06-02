// Compiled seed — runs with plain Node.js
// Generated from seed.ts (avoids requiring ts-node)
"use strict";

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

// ─── Driver templates ─────────────────────────────────────────────────────────
const PYTHON_DRIVER = `import sys
from typing import List

{USER_CODE}

def main():
    tokens = sys.stdin.read().split()
    idx = 0
    n = int(tokens[idx]); idx += 1
    nums = [int(tokens[idx + i]) for i in range(n)]; idx += n
    target = int(tokens[idx])
    sol = Solution()
    result = sol.twoSum(nums, target)
    result.sort()
    print(result[0], result[1])

main()
`;

const PYTHON_USER_TEMPLATE = `from typing import List

class Solution:
    def twoSum(self, nums: List[int], target: int) -> List[int]:
        # Write your solution here
        pass
`;

const CPP_DRIVER = `#include <bits/stdc++.h>
using namespace std;

{USER_CODE}

int main() {
    ios_base::sync_with_stdio(false);
    cin.tie(NULL);
    int n;
    cin >> n;
    vector<int> nums(n);
    for (int i = 0; i < n; i++) cin >> nums[i];
    int target;
    cin >> target;
    Solution sol;
    vector<int> result = sol.twoSum(nums, target);
    sort(result.begin(), result.end());
    cout << result[0] << " " << result[1] << "\\n";
    return 0;
}
`;

const CPP_USER_TEMPLATE = `#include <bits/stdc++.h>
using namespace std;

class Solution {
public:
    vector<int> twoSum(vector<int>& nums, int target) {
        // Write your solution here
        return {};
    }
};
`;

const JAVA_DRIVER = `import java.util.*;
import java.io.*;

{USER_CODE}

public class Main {
    public static void main(String[] args) throws Exception {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        int[] nums = new int[n];
        for (int i = 0; i < n; i++) nums[i] = sc.nextInt();
        int target = sc.nextInt();
        Solution sol = new Solution();
        int[] result = sol.twoSum(nums, target);
        Arrays.sort(result);
        System.out.println(result[0] + " " + result[1]);
    }
}
`;

const JAVA_USER_TEMPLATE = `class Solution {
    public int[] twoSum(int[] nums, int target) {
        // Write your solution here
        return new int[]{};
    }
}
`;

const TWO_SUM_TEST_CASES = [
  { input: '4\n2 7 11 15\n9',    output: '0 1', isSample: true,  orderIndex: 0 },
  { input: '3\n3 2 4\n6',        output: '1 2', isSample: true,  orderIndex: 1 },
  { input: '2\n3 3\n6',          output: '0 1', isSample: false, orderIndex: 2 },
  { input: '5\n1 5 3 2 4\n6',    output: '0 1', isSample: false, orderIndex: 3 }, // 1+5=6
  { input: '4\n-1 -2 -3 -4\n-7', output: '2 3', isSample: false, orderIndex: 4 }, // -3+(-4)=-7
];

async function main() {
  console.log('🌱 Starting comprehensive seed...');

  // 1. Admin User
  const admin = await prisma.user.upsert({
    where: { email: 'admin@leetcode.com' },
    update: {},
    create: {
      username: 'admin',
      email: 'admin@leetcode.com',
      passwordHash: '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
      role: 'ADMIN',
    },
  });
  console.log(`✓ Admin user: ${admin.email}`);

  // 2. Language Configs
  const pythonLang = await prisma.languageConfig.upsert({
    where: { identifier: 'python' },
    update: {
      displayName: 'Python 3.10', fileExtension: '.py', compileCmd: null,
      runCmd: 'python3 /sandbox/solution.py', dockerImage: 'python:3.10-slim',
      timeMultiplier: 3.0, memoryMultiplier: 2.0, runtimeBaselineKb: 12000, isActive: true,
    },
    create: {
      identifier: 'python', displayName: 'Python 3.10', fileExtension: '.py', compileCmd: null,
      runCmd: 'python3 /sandbox/solution.py', dockerImage: 'python:3.10-slim',
      timeMultiplier: 3.0, memoryMultiplier: 2.0, runtimeBaselineKb: 12000, isActive: true,
    },
  });

  const cppLang = await prisma.languageConfig.upsert({
    where: { identifier: 'cpp' },
    update: {
      displayName: 'C++ 17', fileExtension: '.cpp',
      compileCmd: 'g++ -O2 -std=c++17 -o /sandbox/solution /sandbox/solution.cpp',
      runCmd: '/sandbox/solution', dockerImage: 'gcc:12',
      timeMultiplier: 1.0, memoryMultiplier: 1.0, runtimeBaselineKb: 1024, isActive: true,
    },
    create: {
      identifier: 'cpp', displayName: 'C++ 17', fileExtension: '.cpp',
      compileCmd: 'g++ -O2 -std=c++17 -o /sandbox/solution /sandbox/solution.cpp',
      runCmd: '/sandbox/solution', dockerImage: 'gcc:12',
      timeMultiplier: 1.0, memoryMultiplier: 1.0, runtimeBaselineKb: 1024, isActive: true,
    },
  });

  const javaLang = await prisma.languageConfig.upsert({
    where: { identifier: 'java' },
    update: {
      displayName: 'Java 21', fileExtension: '.java',
      compileCmd: 'javac /sandbox/Main.java',
      runCmd: 'java -cp /sandbox Main', dockerImage: 'eclipse-temurin:21-jdk-alpine',
      timeMultiplier: 2.0, memoryMultiplier: 1.5, runtimeBaselineKb: 61440, isActive: true,
    },
    create: {
      identifier: 'java', displayName: 'Java 21', fileExtension: '.java',
      compileCmd: 'javac /sandbox/Main.java',
      runCmd: 'java -cp /sandbox Main', dockerImage: 'eclipse-temurin:21-jdk-alpine',
      timeMultiplier: 2.0, memoryMultiplier: 1.5, runtimeBaselineKb: 61440, isActive: true,
    },
  });
  console.log('✓ Languages: python, cpp, java');

  // 3. Problem: Two Sum
  const problem = await prisma.problem.upsert({
    where: { slug: 'two-sum' },
    update: {
      title: 'Two Sum',
      statement: `Given an array of integers \`nums\` and an integer \`target\`, return **indices** of the two numbers such that they add up to \`target\`.\n\nYou may assume that each input would have **exactly one solution**, and you may not use the same element twice.\n\n**Example 1:**\n\`\`\`\nInput:  nums = [2,7,11,15], target = 9\nOutput: 0 1\n\`\`\`\n\n**Example 2:**\n\`\`\`\nInput:  nums = [3,2,4], target = 6\nOutput: 1 2\n\`\`\``,
      constraints: `- \`2 <= nums.length <= 10^4\`\n- \`-10^9 <= nums[i] <= 10^9\`\n- \`-10^9 <= target <= 10^9\`\n- Only one valid answer exists.`,
      inputFormat: `Line 1: n (array length)\nLine 2: n space-separated integers\nLine 3: target integer`,
      outputFormat: `Two space-separated 0-based indices (sorted ascending) that sum to target.`,
      isPublished: true,
    },
    create: {
      slug: 'two-sum', title: 'Two Sum', difficulty: 'EASY',
      statement: `Given an array of integers \`nums\` and an integer \`target\`, return **indices** of the two numbers such that they add up to \`target\`.\n\nYou may assume that each input would have **exactly one solution**, and you may not use the same element twice.\n\n**Example 1:**\n\`\`\`\nInput:  nums = [2,7,11,15], target = 9\nOutput: 0 1\n\`\`\`\n\n**Example 2:**\n\`\`\`\nInput:  nums = [3,2,4], target = 6\nOutput: 1 2\n\`\`\``,
      constraints: `- \`2 <= nums.length <= 10^4\`\n- \`-10^9 <= nums[i] <= 10^9\`\n- \`-10^9 <= target <= 10^9\`\n- Only one valid answer exists.`,
      inputFormat: `Line 1: n (array length)\nLine 2: n space-separated integers\nLine 3: target integer`,
      outputFormat: `Two space-separated 0-based indices (sorted ascending) that sum to target.`,
      timeLimitMs: 2000, memoryLimitMb: 256, isPublished: true,
      createdById: admin.id, xpReward: 10, version: 1,
    },
  });
  console.log(`✓ Problem: ${problem.slug}`);

  // 4. Test Cases
  const existingTcCount = await prisma.testCase.count({ where: { problemId: problem.id } });
  if (existingTcCount === 0) {
    for (const tc of TWO_SUM_TEST_CASES) {
      await prisma.testCase.create({
        data: {
          problemId:       problem.id,
          inputObjectKey:  `problems/${problem.id}/tc_${tc.orderIndex}.in`,
          outputObjectKey: `problems/${problem.id}/tc_${tc.orderIndex}.out`,
          inlineInput:     tc.input,
          inlineOutput:    tc.output,
          isSample:        tc.isSample,
          orderIndex:      tc.orderIndex,
          checkerType:     'EXACT',
        },
      });
    }
    console.log(`✓ Test cases: ${TWO_SUM_TEST_CASES.length} created`);
  } else {
    // Update inline data for existing test cases
    const existingTcs = await prisma.testCase.findMany({
      where: { problemId: problem.id },
      orderBy: { orderIndex: 'asc' },
    });
    for (let i = 0; i < Math.min(existingTcs.length, TWO_SUM_TEST_CASES.length); i++) {
      await prisma.testCase.update({
        where: { id: existingTcs[i].id },
        data: {
          inlineInput:  TWO_SUM_TEST_CASES[i].input,
          inlineOutput: TWO_SUM_TEST_CASES[i].output,
        },
      });
    }
    console.log(`✓ Test cases: ${existingTcCount} updated with inline data`);
  }

  // 5. Starter Codes
  const langMappings = [
    { lang: pythonLang, userTpl: PYTHON_USER_TEMPLATE, driverTpl: PYTHON_DRIVER },
    { lang: cppLang,    userTpl: CPP_USER_TEMPLATE,    driverTpl: CPP_DRIVER    },
    { lang: javaLang,   userTpl: JAVA_USER_TEMPLATE,   driverTpl: JAVA_DRIVER   },
  ];

  for (const { lang, userTpl, driverTpl } of langMappings) {
    const existing = await prisma.starterCode.findUnique({
      where: { problemId_languageId: { problemId: problem.id, languageId: lang.id } },
    });
    if (!existing) {
      await prisma.starterCode.create({
        data: { problemId: problem.id, languageId: lang.id, userTemplate: userTpl, driverTemplate: driverTpl },
      });
    } else {
      await prisma.starterCode.update({
        where: { problemId_languageId: { problemId: problem.id, languageId: lang.id } },
        data: { userTemplate: userTpl, driverTemplate: driverTpl },
      });
    }
    console.log(`✓ StarterCode: ${lang.identifier}`);
  }

  console.log('\n🎉 Seeding completed successfully!');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
