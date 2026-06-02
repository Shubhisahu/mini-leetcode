# LeetCode Clone Implementation Plan

This document outlines the architecture, technology stack, and step-by-step implementation plan for building a robust, production-ready LeetCode clone with code execution, scoring, and live contest features.

## User Review Required

> [!IMPORTANT]  
> **Code Execution Security:** Running user-submitted code requires strict sandboxing. Standard Docker is insufficient. A dedicated Sandbox Isolation Layer (like `Isolate` or `gVisor`) MUST be implemented to provide true kernel-level security and precise resource constraints.
> **Infrastructure Cost:** Hosting a code execution engine with proper sandboxing can be resource-intensive and requires careful scaling. 

## Open Questions

> [!WARNING]  
> 1. **Authentication:** Do you want to use standard Email/Password authentication, or integrate OAuth providers like GitHub and Google?
> 2. **Supported Languages:** Which programming languages do you want to support initially (e.g., Python, JavaScript, C++, Java)?
> 3. **Contest Real-time Features:** Do you want real-time updating leaderboards for the live contests?

## Technology Stack

Based on the requirements for a highly interactive and scalable platform, here is the recommended technology stack:

### Frontend
* **Framework:** Next.js (React) - Provides Server-Side Rendering (SSR) for fast page loads and SEO optimization.
* **Styling:** Vanilla CSS (CSS Modules) - For flexible, custom, and premium styling without reliance on utility frameworks unless explicitly requested.
* **Code Editor:** Monaco Editor - The engine behind VS Code, providing syntax highlighting, autocomplete, and a professional coding experience.
* **State Management:** Zustand or React Context for managing user sessions and contest states.

### Backend
* **Server:** Node.js with Express - Lightweight and highly performant for API handling.
* **Database:** PostgreSQL - Relational database for structured data (Users, Problems, Submissions, Contests).
* **ORM:** Prisma - Type-safe database client.
* **Caching & Pub/Sub:** Redis - Used for caching problem descriptions, rate limiting, and managing live leaderboards during contests.
* **Message Queue:** BullMQ / RabbitMQ - To handle asynchronous code execution requests so the main API server isn't blocked.

### Code Execution Engine & Sandbox Isolation Layer (The "Compiler")
This layer uses a multi-tiered security model and separates evaluation logic from raw execution:
* **Judge Service:** A lightweight service (Node.js/Go) that pulls submissions from the queue, fetches test cases, and orchestrates the Runner. After execution, it compares the raw output against expected results (or runs custom checker scripts) to determine the verdict (e.g., Accepted, Wrong Answer).
* **Runner Service:** A specialized, "dumb" execution node. It receives code and inputs from the Judge, spins up the secure sandbox, executes the code, and returns raw metrics (stdout, stderr, exit code, time, memory).
* **Base Containerization (Runner):** Docker - Provides the base image and filesystem.
* **Isolation Boundary (Runner):** gVisor (runsc) or Firecracker - Provides the strict kernel-level boundary.
* **Syscall Filtering (Runner):** seccomp profiles - Strict filters blocking dangerous system calls.
* **Resource Limitation (Runner):** cgroups (Control Groups) - Enforces hard limits on memory and CPU time.

## Proposed Architecture: Modular Monolith + Judge Cluster

To balance speed of development with enterprise scalability, we will adopt a **Modular Monolith paired with a Microservice Judge Cluster**. This approach keeps business logic simple to deploy while isolating the dangerous, resource-intensive execution environment.

### 1. The Modular Monolith (Core Platform)
A single Node.js (Express/NestJS) application containing strictly separated internal modules. This avoids the operational nightmare of managing 5 different web services early on.
* **Frontend:** Next.js application for UI.
* **API Module:** Handles User Authentication, serving Problems, and receiving code submissions. Includes an Admin interface for managing test cases.
* **Scoring Module:** Calculates Elo rating changes and XP internally. Crucially, it supports **Rejudging** by reverting previous scores and recalculating ratings if a test case is modified.
* **Contest Module:** Manages live timers, time penalties, and real-time Redis Leaderboards.
* **WebSocket Gateway:** Streams verdicts and leaderboard updates directly to clients.

### 2. The Microservice Judge Cluster (The Sandbox Fleet)
A separate, horizontally scalable fleet of worker nodes that pull jobs from a priority Message Queue (BullMQ/Redis) populated by the Monolith.
* **Priority Queue:** Ensures live user submissions are processed immediately, while bulk "Rejudge" jobs run at a lower priority to prevent starvation.
* **Language Abstraction Layer:** A Strategy Pattern implementation within the Runner. It dynamically loads configurations for different languages (Python, C++, Java), dictating compilation steps, execution commands, file extensions, and language-specific resource multipliers (e.g., granting Python 2x the time limit of C++).
* **Judge Service:** Pulls the job, fetches test cases, and orchestrates the Runner.
* **Runner Service:** A specialized execution node using **gVisor/Firecracker**, **seccomp**, and **cgroups** for kernel-level security.
* **Result Publishing:** Once execution finishes, the Judge pushes a `SubmissionEvaluated` event back to the Monolith for scoring.

## Step-by-Step Implementation Plan

### Phase 1: Foundation & Modular Monolith
* Set up the Next.js frontend and the Node.js backend repositories.
* Design the core PostgreSQL schema to support immutable rejudge logging:
  * `User`: Credentials, profile, overall rank.
  * `Problem`: Title, description, difficulty, starter code templates.
  * `LanguageConfig`: Compilation commands, execution flags, file extensions, and resource multipliers (Time/Memory limits) for each supported language.
  * `TestCase`: Inputs and expected outputs (public and hidden).
  * `Submission`: The top-level entity for a user's code submission (Code, Language).
  * `JudgeRun`: Represents a single execution attempt of a Submission. If a submission is rejudged, a new `JudgeRun` is created rather than overwriting old data.
  * `VerdictHistory`: Tracks how the status of a `Submission` has changed over time across multiple `JudgeRuns`.
* Build the API Module (Auth, Problem CRUD) and the Frontend Problem Workspace (Monaco Editor).

### Phase 2: The Judge Cluster
* Integrate a Redis-backed queue (BullMQ) into the Monolith to dispatch submissions.
* Build the isolated **Judge Cluster Worker Image**:
  * Extract the evaluation logic into the Judge Service.
  * Implement the Runner Service using **gVisor/Firecracker**, `seccomp`, and `cgroups`.
* Connect the Monolith to listen for evaluated results from the Judge Cluster and update the database.

### Phase 3: Advanced Scoring, Rejudging, & Live Contests
* Build the **Scoring Module** inside the monolith to dynamically update user Elo ratings and global rankings based on Judge results.
* Implement the **Rejudge System**: 
  * Admin endpoint to push all past submissions for a problem back into the lower-priority queue.
  * Scoring logic to gracefully revert old Elo/XP changes and apply the new outcomes.
* Build the **Contest Module** inside the monolith:
  * Implement contest registration, problem locking, and ICPC/LeetCode style time penalties.
  * Implement the fast **Redis Leaderboard**.
* Implement the WebSocket Gateway in the monolith to stream live verdicts and leaderboard changes to the Next.js frontend.

## Verification Plan

### Automated Tests
* **Backend:** API integration tests using Jest/Supertest for submission flows.
* **Execution Engine:** Unit tests verifying that malicious code (e.g., trying to read server files, infinite loops) is properly blocked and terminated by the Docker sandbox.

### Manual Verification
* **End-to-End Flow:** Manually create a problem with test cases, write a correct solution, submit it, and verify the "Accepted" status and score calculation.
* **Contest Simulation:** Spin up a test contest, register multiple test accounts, submit various correct/incorrect solutions concurrently, and verify the live leaderboard updates correctly in real-time.
