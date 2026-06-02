/**
 * add-problems.js
 * Adds 5 new problems to the database with full test cases and driver templates.
 * Run with: node prisma/add-problems.js
 */
"use strict";

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

// ═══════════════════════════════════════════════════════════════════════════════
// PROBLEM DEFINITIONS
// Each problem has: meta, testCases, and perLang (Python/C++/Java templates)
// ═══════════════════════════════════════════════════════════════════════════════

const PROBLEMS = [

  // ─── 1. Valid Parentheses ──────────────────────────────────────────────────
  {
    slug: 'valid-parentheses',
    title: 'Valid Parentheses',
    difficulty: 'EASY',
    xpReward: 10,
    timeLimitMs: 2000,
    memoryLimitMb: 256,
    statement: `Given a string \`s\` containing just the characters \`'('\`, \`')'\`, \`'{'\`, \`'}'\`, \`'['\` and \`']'\`, determine if the input string is **valid**.

An input string is valid if:
1. Open brackets must be closed by the same type of brackets.
2. Open brackets must be closed in the correct order.
3. Every close bracket has a corresponding open bracket of the same type.

**Example 1:**
\`\`\`
Input:  s = "()"
Output: true
\`\`\`

**Example 2:**
\`\`\`
Input:  s = "()[]{}"
Output: true
\`\`\`

**Example 3:**
\`\`\`
Input:  s = "(]"
Output: false
\`\`\``,
    constraints: `- \`1 <= s.length <= 10^4\`
- \`s\` consists of parentheses only \`'()[]{}'\``,
    inputFormat: `A single line containing the string \`s\`.`,
    outputFormat: `\`true\` if valid, \`false\` otherwise.`,
    testCases: [
      { input: '()',       output: 'true',  isSample: true,  orderIndex: 0 },
      { input: '()[]{}',  output: 'true',  isSample: true,  orderIndex: 1 },
      { input: '(]',      output: 'false', isSample: true,  orderIndex: 2 },
      { input: '([)]',    output: 'false', isSample: false, orderIndex: 3 },
      { input: '{[]}',    output: 'true',  isSample: false, orderIndex: 4 },
    ],
    perLang: {
      python: {
        userTemplate: `class Solution:
    def isValid(self, s: str) -> bool:
        # Write your solution here
        pass
`,
        driverTemplate: `import sys

{USER_CODE}

def main():
    s = sys.stdin.read().strip()
    sol = Solution()
    result = sol.isValid(s)
    print("true" if result else "false")

main()
`,
      },
      cpp: {
        userTemplate: `#include <bits/stdc++.h>
using namespace std;

class Solution {
public:
    bool isValid(string s) {
        // Write your solution here
        return false;
    }
};
`,
        driverTemplate: `#include <bits/stdc++.h>
using namespace std;

{USER_CODE}

int main() {
    string s;
    cin >> s;
    Solution sol;
    cout << (sol.isValid(s) ? "true" : "false") << "\\n";
    return 0;
}
`,
      },
      java: {
        userTemplate: `class Solution {
    public boolean isValid(String s) {
        // Write your solution here
        return false;
    }
}
`,
        driverTemplate: `import java.util.*;

{USER_CODE}

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        String s = sc.next();
        Solution sol = new Solution();
        System.out.println(sol.isValid(s) ? "true" : "false");
    }
}
`,
      },
    },
  },

  // ─── 2. Best Time to Buy and Sell Stock ───────────────────────────────────
  {
    slug: 'best-time-to-buy-and-sell-stock',
    title: 'Best Time to Buy and Sell Stock',
    difficulty: 'EASY',
    xpReward: 15,
    timeLimitMs: 2000,
    memoryLimitMb: 256,
    statement: `You are given an array \`prices\` where \`prices[i]\` is the price of a given stock on the \`i-th\` day.

You want to maximize your profit by choosing a **single day** to buy one stock and choosing a **different day in the future** to sell that stock.

Return the **maximum profit** you can achieve from this transaction. If you cannot achieve any profit, return \`0\`.

**Example 1:**
\`\`\`
Input:  prices = [7,1,5,3,6,4]
Output: 5
\`\`\`
Explanation: Buy on day 2 (price = 1) and sell on day 5 (price = 6), profit = 6 - 1 = 5.

**Example 2:**
\`\`\`
Input:  prices = [7,6,4,3,1]
Output: 0
\`\`\`
Explanation: No transaction gives positive profit.`,
    constraints: `- \`1 <= prices.length <= 10^5\`
- \`0 <= prices[i] <= 10^4\``,
    inputFormat: `Line 1: n (number of days)
Line 2: n space-separated integers (prices)`,
    outputFormat: `A single integer — the maximum profit (0 if no profit possible).`,
    testCases: [
      { input: '6\n7 1 5 3 6 4',  output: '5', isSample: true,  orderIndex: 0 },
      { input: '5\n7 6 4 3 1',    output: '0', isSample: true,  orderIndex: 1 },
      { input: '1\n5',            output: '0', isSample: false, orderIndex: 2 },
      { input: '4\n2 4 1 5',      output: '4', isSample: false, orderIndex: 3 },
      { input: '6\n3 2 6 5 0 3',  output: '4', isSample: false, orderIndex: 4 },
    ],
    perLang: {
      python: {
        userTemplate: `from typing import List

class Solution:
    def maxProfit(self, prices: List[int]) -> int:
        # Write your solution here
        pass
`,
        driverTemplate: `import sys
from typing import List

{USER_CODE}

def main():
    tokens = sys.stdin.read().split()
    idx = 0
    n = int(tokens[idx]); idx += 1
    prices = [int(tokens[idx + i]) for i in range(n)]
    sol = Solution()
    print(sol.maxProfit(prices))

main()
`,
      },
      cpp: {
        userTemplate: `#include <bits/stdc++.h>
using namespace std;

class Solution {
public:
    int maxProfit(vector<int>& prices) {
        // Write your solution here
        return 0;
    }
};
`,
        driverTemplate: `#include <bits/stdc++.h>
using namespace std;

{USER_CODE}

int main() {
    ios_base::sync_with_stdio(false);
    cin.tie(NULL);
    int n; cin >> n;
    vector<int> prices(n);
    for (int i = 0; i < n; i++) cin >> prices[i];
    Solution sol;
    cout << sol.maxProfit(prices) << "\\n";
    return 0;
}
`,
      },
      java: {
        userTemplate: `class Solution {
    public int maxProfit(int[] prices) {
        // Write your solution here
        return 0;
    }
}
`,
        driverTemplate: `import java.util.*;

{USER_CODE}

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        int[] prices = new int[n];
        for (int i = 0; i < n; i++) prices[i] = sc.nextInt();
        Solution sol = new Solution();
        System.out.println(sol.maxProfit(prices));
    }
}
`,
      },
    },
  },

  // ─── 3. Maximum Subarray ──────────────────────────────────────────────────
  {
    slug: 'maximum-subarray',
    title: 'Maximum Subarray',
    difficulty: 'MEDIUM',
    xpReward: 20,
    timeLimitMs: 2000,
    memoryLimitMb: 256,
    statement: `Given an integer array \`nums\`, find the **subarray** with the largest sum, and return its sum.

A **subarray** is a contiguous non-empty sequence of elements within an array.

**Example 1:**
\`\`\`
Input:  nums = [-2,1,-3,4,-1,2,1,-5,4]
Output: 6
\`\`\`
Explanation: The subarray [4,-1,2,1] has the largest sum = 6.

**Example 2:**
\`\`\`
Input:  nums = [1]
Output: 1
\`\`\`

**Example 3:**
\`\`\`
Input:  nums = [5,4,-1,7,8]
Output: 23
\`\`\``,
    constraints: `- \`1 <= nums.length <= 10^5\`
- \`-10^4 <= nums[i] <= 10^4\``,
    inputFormat: `Line 1: n (array length)
Line 2: n space-separated integers`,
    outputFormat: `A single integer — the maximum subarray sum.`,
    testCases: [
      { input: '9\n-2 1 -3 4 -1 2 1 -5 4', output: '6',  isSample: true,  orderIndex: 0 },
      { input: '1\n1',                       output: '1',  isSample: true,  orderIndex: 1 },
      { input: '5\n5 4 -1 7 8',              output: '23', isSample: true,  orderIndex: 2 },
      { input: '3\n-2 -3 -1',                output: '-1', isSample: false, orderIndex: 3 },
      { input: '6\n-1 2 3 -4 5 -2',          output: '6',  isSample: false, orderIndex: 4 },
    ],
    perLang: {
      python: {
        userTemplate: `from typing import List

class Solution:
    def maxSubArray(self, nums: List[int]) -> int:
        # Write your solution here
        pass
`,
        driverTemplate: `import sys
from typing import List

{USER_CODE}

def main():
    tokens = sys.stdin.read().split()
    n = int(tokens[0])
    nums = [int(tokens[i + 1]) for i in range(n)]
    sol = Solution()
    print(sol.maxSubArray(nums))

main()
`,
      },
      cpp: {
        userTemplate: `#include <bits/stdc++.h>
using namespace std;

class Solution {
public:
    int maxSubArray(vector<int>& nums) {
        // Write your solution here
        return 0;
    }
};
`,
        driverTemplate: `#include <bits/stdc++.h>
using namespace std;

{USER_CODE}

int main() {
    ios_base::sync_with_stdio(false);
    cin.tie(NULL);
    int n; cin >> n;
    vector<int> nums(n);
    for (int i = 0; i < n; i++) cin >> nums[i];
    Solution sol;
    cout << sol.maxSubArray(nums) << "\\n";
    return 0;
}
`,
      },
      java: {
        userTemplate: `class Solution {
    public int maxSubArray(int[] nums) {
        // Write your solution here
        return 0;
    }
}
`,
        driverTemplate: `import java.util.*;

{USER_CODE}

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        int[] nums = new int[n];
        for (int i = 0; i < n; i++) nums[i] = sc.nextInt();
        Solution sol = new Solution();
        System.out.println(sol.maxSubArray(nums));
    }
}
`,
      },
    },
  },

  // ─── 4. Climbing Stairs ───────────────────────────────────────────────────
  {
    slug: 'climbing-stairs',
    title: 'Climbing Stairs',
    difficulty: 'EASY',
    xpReward: 10,
    timeLimitMs: 2000,
    memoryLimitMb: 256,
    statement: `You are climbing a staircase. It takes \`n\` steps to reach the top.

Each time you can either climb **1** or **2** steps. In how many distinct ways can you climb to the top?

**Example 1:**
\`\`\`
Input:  n = 2
Output: 2
\`\`\`
Explanation: There are two ways to climb to the top.
1. 1 step + 1 step
2. 2 steps

**Example 2:**
\`\`\`
Input:  n = 3
Output: 3
\`\`\`
Explanation: There are three ways to climb to the top.
1. 1 step + 1 step + 1 step
2. 1 step + 2 steps
3. 2 steps + 1 step`,
    constraints: `- \`1 <= n <= 45\``,
    inputFormat: `A single integer \`n\`.`,
    outputFormat: `A single integer — the number of distinct ways to climb to the top.`,
    testCases: [
      { input: '2',  output: '2',  isSample: true,  orderIndex: 0 },
      { input: '3',  output: '3',  isSample: true,  orderIndex: 1 },
      { input: '1',  output: '1',  isSample: false, orderIndex: 2 },
      { input: '5',  output: '8',  isSample: false, orderIndex: 3 },
      { input: '10', output: '89', isSample: false, orderIndex: 4 },
    ],
    perLang: {
      python: {
        userTemplate: `class Solution:
    def climbStairs(self, n: int) -> int:
        # Write your solution here
        pass
`,
        driverTemplate: `import sys

{USER_CODE}

def main():
    n = int(sys.stdin.read().strip())
    sol = Solution()
    print(sol.climbStairs(n))

main()
`,
      },
      cpp: {
        userTemplate: `#include <bits/stdc++.h>
using namespace std;

class Solution {
public:
    int climbStairs(int n) {
        // Write your solution here
        return 0;
    }
};
`,
        driverTemplate: `#include <bits/stdc++.h>
using namespace std;

{USER_CODE}

int main() {
    int n; cin >> n;
    Solution sol;
    cout << sol.climbStairs(n) << "\\n";
    return 0;
}
`,
      },
      java: {
        userTemplate: `class Solution {
    public int climbStairs(int n) {
        // Write your solution here
        return 0;
    }
}
`,
        driverTemplate: `import java.util.*;

{USER_CODE}

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        Solution sol = new Solution();
        System.out.println(sol.climbStairs(n));
    }
}
`,
      },
    },
  },

  // ─── 5. Binary Search ─────────────────────────────────────────────────────
  {
    slug: 'binary-search',
    title: 'Binary Search',
    difficulty: 'EASY',
    xpReward: 10,
    timeLimitMs: 2000,
    memoryLimitMb: 256,
    statement: `Given an array of integers \`nums\` which is sorted in ascending order, and an integer \`target\`, write a function to search \`target\` in \`nums\`. If \`target\` exists, return its index. Otherwise, return \`-1\`.

You must write an algorithm with **O(log n)** runtime complexity.

**Example 1:**
\`\`\`
Input:  nums = [-1,0,3,5,9,12], target = 9
Output: 4
\`\`\`
Explanation: 9 exists in nums and its index is 4.

**Example 2:**
\`\`\`
Input:  nums = [-1,0,3,5,9,12], target = 2
Output: -1
\`\`\`
Explanation: 2 does not exist in nums so return -1.`,
    constraints: `- \`1 <= nums.length <= 10^4\`
- \`-10^4 < nums[i], target < 10^4\`
- All the integers in \`nums\` are **unique**.
- \`nums\` is sorted in ascending order.`,
    inputFormat: `Line 1: n (array length)
Line 2: n sorted space-separated integers
Line 3: target integer`,
    outputFormat: `The 0-based index of target, or \`-1\` if not found.`,
    testCases: [
      { input: '6\n-1 0 3 5 9 12\n9',  output: '4',  isSample: true,  orderIndex: 0 },
      { input: '6\n-1 0 3 5 9 12\n2',  output: '-1', isSample: true,  orderIndex: 1 },
      { input: '1\n5\n5',              output: '0',  isSample: false, orderIndex: 2 },
      { input: '3\n1 3 5\n3',          output: '1',  isSample: false, orderIndex: 3 },
      { input: '5\n1 2 3 4 5\n6',      output: '-1', isSample: false, orderIndex: 4 },
    ],
    perLang: {
      python: {
        userTemplate: `from typing import List

class Solution:
    def search(self, nums: List[int], target: int) -> int:
        # Write your solution here
        pass
`,
        driverTemplate: `import sys
from typing import List

{USER_CODE}

def main():
    tokens = sys.stdin.read().split()
    idx = 0
    n = int(tokens[idx]); idx += 1
    nums = [int(tokens[idx + i]) for i in range(n)]; idx += n
    target = int(tokens[idx])
    sol = Solution()
    print(sol.search(nums, target))

main()
`,
      },
      cpp: {
        userTemplate: `#include <bits/stdc++.h>
using namespace std;

class Solution {
public:
    int search(vector<int>& nums, int target) {
        // Write your solution here
        return -1;
    }
};
`,
        driverTemplate: `#include <bits/stdc++.h>
using namespace std;

{USER_CODE}

int main() {
    ios_base::sync_with_stdio(false);
    cin.tie(NULL);
    int n; cin >> n;
    vector<int> nums(n);
    for (int i = 0; i < n; i++) cin >> nums[i];
    int target; cin >> target;
    Solution sol;
    cout << sol.search(nums, target) << "\\n";
    return 0;
}
`,
      },
      java: {
        userTemplate: `class Solution {
    public int search(int[] nums, int target) {
        // Write your solution here
        return -1;
    }
}
`,
        driverTemplate: `import java.util.*;

{USER_CODE}

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        int[] nums = new int[n];
        for (int i = 0; i < n; i++) nums[i] = sc.nextInt();
        int target = sc.nextInt();
        Solution sol = new Solution();
        System.out.println(sol.search(nums, target));
    }
}
`,
      },
    },
  },
];

// ═══════════════════════════════════════════════════════════════════════════════
// SEED RUNNER
// ═══════════════════════════════════════════════════════════════════════════════

async function main() {
  console.log('🌱 Adding problems...\n');

  // Load language configs from DB
  const langs = await prisma.languageConfig.findMany({
    where: { identifier: { in: ['python', 'cpp', 'java'] } },
  });
  const langMap = Object.fromEntries(langs.map(l => [l.identifier, l]));

  if (!langMap.python || !langMap.cpp || !langMap.java) {
    console.error('❌ Language configs missing! Run seed.js first.');
    process.exit(1);
  }

  // Get admin user
  const admin = await prisma.user.findUnique({ where: { email: 'admin@leetcode.com' } });

  for (const prob of PROBLEMS) {
    console.log(`📝 ${prob.title} (${prob.difficulty})`);

    // 1. Upsert problem
    const problem = await prisma.problem.upsert({
      where: { slug: prob.slug },
      update: {
        title:        prob.title,
        statement:    prob.statement,
        constraints:  prob.constraints,
        inputFormat:  prob.inputFormat,
        outputFormat: prob.outputFormat,
        isPublished:  true,
      },
      create: {
        slug:         prob.slug,
        title:        prob.title,
        difficulty:   prob.difficulty,
        statement:    prob.statement,
        constraints:  prob.constraints,
        inputFormat:  prob.inputFormat,
        outputFormat: prob.outputFormat,
        timeLimitMs:  prob.timeLimitMs,
        memoryLimitMb: prob.memoryLimitMb,
        xpReward:     prob.xpReward,
        isPublished:  true,
        version:      1,
        createdById:  admin?.id,
      },
    });

    // 2. Test cases
    const existingTcCount = await prisma.testCase.count({ where: { problemId: problem.id } });
    if (existingTcCount === 0) {
      for (const tc of prob.testCases) {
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
      console.log(`   ✓ ${prob.testCases.length} test cases created`);
    } else {
      console.log(`   ✓ ${existingTcCount} test cases already exist`);
    }

    // 3. Starter codes for all 3 languages
    for (const [langId, templates] of Object.entries(prob.perLang)) {
      const lang = langMap[langId];
      if (!lang) continue;

      await prisma.starterCode.upsert({
        where: { problemId_languageId: { problemId: problem.id, languageId: lang.id } },
        update: { userTemplate: templates.userTemplate, driverTemplate: templates.driverTemplate },
        create: {
          problemId:      problem.id,
          languageId:     lang.id,
          userTemplate:   templates.userTemplate,
          driverTemplate: templates.driverTemplate,
        },
      });
    }
    console.log(`   ✓ Starter codes: python, cpp, java\n`);
  }

  console.log('🎉 All problems added successfully!');
  console.log(`\nProblems now available:`);
  const all = await prisma.problem.findMany({ where: { isPublished: true }, select: { slug: true, title: true, difficulty: true } });
  all.forEach((p, i) => console.log(`  ${i + 1}. ${p.title} (${p.difficulty})`));
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
