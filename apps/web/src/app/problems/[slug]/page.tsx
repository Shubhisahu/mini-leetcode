"use client";

import React, { use, useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import CodeEditor from '@/components/CodeEditor';
import Navbar from '@/components/Navbar';

interface Problem {
  id: string;
  slug: string;
  title: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  statement: string;
  constraints?: string;
  inputFormat?: string;
  outputFormat?: string;
  xpReward: number;
  timeLimitMs: number;
  memoryLimitMb: number;
  tags?: { tag: { name: string } }[];
}

const diffClass: Record<string, string> = {
  EASY: 'easy', MEDIUM: 'medium', HARD: 'hard',
};
const diffLabel: Record<string, string> = {
  EASY: 'Easy', MEDIUM: 'Medium', HARD: 'Hard',
};

export default function ProblemWorkspace({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = use(params);

  const [problem, setProblem]       = useState<Problem | null>(null);
  const [starterCode, setStarterCode] = useState('');
  const [language, setLanguage]     = useState('python');
  const [loading, setLoading]       = useState(true);
  const [error, setError]           = useState<string | null>(null);
  const [activeTab, setActiveTab]   = useState<'description' | 'editorial'>('description');

  useEffect(() => {
    const load = async () => {
      try {
        const probRes = await fetch(`http://localhost:8080/api/problems/${slug}`);
        if (!probRes.ok) throw new Error('Problem not found');
        const prob: Problem = await probRes.json();
        setProblem(prob);

        // Try to fetch starter code for default language
        const codeRes = await fetch(
          `http://localhost:8080/api/problems/${slug}/starter/${language}`
        );
        if (codeRes.ok) {
          const { code } = await codeRes.json();
          setStarterCode(code);
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Unknown error');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [slug]);

  if (loading) {
    return (
      <div className="page-container">
        <Navbar />
        <div className="loading-state">
          <span className="spinner" style={{ width: 20, height: 20 }} />
          Loading workspace…
        </div>
      </div>
    );
  }

  if (error || !problem) {
    return (
      <div className="page-container">
        <Navbar />
        <div className="loading-state" style={{ color: 'var(--verdict-wa)' }}>
          {error || 'Problem not found'}
        </div>
      </div>
    );
  }

  return (
    <div className="page-container">
      <Navbar />

      <div className="workspace-layout">
        {/* ─── Left Panel: Problem Description ─── */}
        <div className="problem-panel">
          <div className="problem-panel-tabs">
            <div
              className={`panel-tab ${activeTab === 'description' ? 'active' : ''}`}
              onClick={() => setActiveTab('description')}
            >
              Description
            </div>
            <div
              className={`panel-tab ${activeTab === 'editorial' ? 'active' : ''}`}
              onClick={() => setActiveTab('editorial')}
            >
              Editorial
            </div>
          </div>

          <div className="problem-panel-body">
            {activeTab === 'description' ? (
              <>
                <h1 className="problem-title">{problem.title}</h1>

                <div className="problem-meta">
                  <span className={`difficulty-badge ${diffClass[problem.difficulty] ?? ''}`}>
                    {diffLabel[problem.difficulty] ?? problem.difficulty}
                  </span>
                  <span className="xp-badge">+{problem.xpReward} XP</span>
                  <span className="xp-badge">⏱ {problem.timeLimitMs / 1000}s</span>
                  <span className="xp-badge">💾 {problem.memoryLimitMb} MB</span>
                </div>

                {problem.tags && problem.tags.length > 0 && (
                  <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
                    {problem.tags.map(({ tag }) => (
                      <span key={tag.name} style={{
                        fontSize: '0.72rem', fontWeight: 600,
                        color: 'var(--text-muted)', background: 'var(--bg-overlay)',
                        border: '1px solid var(--border-subtle)',
                        padding: '0.15rem 0.55rem', borderRadius: '999px'
                      }}>
                        {tag.name}
                      </span>
                    ))}
                  </div>
                )}

                <div className="problem-statement">
                  <ReactMarkdown>{problem.statement}</ReactMarkdown>

                  {problem.inputFormat && (
                    <>
                      <p style={{ marginTop: '1.25rem', marginBottom: '0.4rem' }}>
                        <strong>Input Format</strong>
                      </p>
                      <ReactMarkdown>{problem.inputFormat}</ReactMarkdown>
                    </>
                  )}

                  {problem.outputFormat && (
                    <>
                      <p style={{ marginTop: '1rem', marginBottom: '0.4rem' }}>
                        <strong>Output Format</strong>
                      </p>
                      <ReactMarkdown>{problem.outputFormat}</ReactMarkdown>
                    </>
                  )}

                  {problem.constraints && (
                    <>
                      <p style={{ marginTop: '1rem', marginBottom: '0.4rem' }}>
                        <strong>Constraints</strong>
                      </p>
                      <ReactMarkdown>{problem.constraints}</ReactMarkdown>
                    </>
                  )}
                </div>
              </>
            ) : (
              <div className="empty-state" style={{ marginTop: '2rem' }}>
                Editorial not yet published.
              </div>
            )}
          </div>
        </div>

        {/* ─── Right Panel: Code Editor ─── */}
        <div className="editor-panel">
          <CodeEditor
            problemSlug={slug}
            initialCode={starterCode}
            language={language}
          />
        </div>
      </div>
    </div>
  );
}
