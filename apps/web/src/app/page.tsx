import Navbar from '../components/Navbar';
import Link from 'next/link';

interface Problem {
  id: string;
  slug: string;
  title: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  xpReward: number;
}

async function fetchProblems(): Promise<Problem[]> {
  try {
    const res = await fetch('http://localhost:8080/api/problems', {
      cache: 'no-store',
    });
    if (!res.ok) throw new Error('Failed');
    return res.json();
  } catch {
    return [];
  }
}

const diffLabel: Record<string, string> = {
  EASY:   'Easy',
  MEDIUM: 'Medium',
  HARD:   'Hard',
};

const diffClass: Record<string, string> = {
  EASY:   'easy',
  MEDIUM: 'medium',
  HARD:   'hard',
};

export default async function HomePage() {
  const problems = await fetchProblems();

  return (
    <div className="page-container" style={{ height: '100vh', overflow: 'auto' }}>
      <Navbar />

      <main className="problems-page">
        <h1>Problems</h1>

        <div className="problems-table">
          <div className="problems-table-header">
            <span>Title</span>
            <span>Difficulty</span>
            <span>XP</span>
          </div>

          {problems.length === 0 ? (
            <div className="empty-state">
              No problems found. Make sure the backend is running.
            </div>
          ) : (
            problems.map((p, idx) => (
              <Link key={p.id} href={`/problems/${p.slug}`} className="problem-row">
                <span className="problem-row-title">
                  <span style={{ color: 'var(--text-muted)', marginRight: '0.75rem' }}>
                    {idx + 1}.
                  </span>
                  {p.title}
                </span>
                <span className={`difficulty-badge ${diffClass[p.difficulty] ?? ''}`}>
                  {diffLabel[p.difficulty] ?? p.difficulty}
                </span>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  +{p.xpReward} XP
                </span>
              </Link>
            ))
          )}
        </div>
      </main>
    </div>
  );
}
