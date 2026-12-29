import type { DisplayStatus } from "@/lib/useGame";
import type { Question } from "@prisma/client";
export type Team = { id: string; name: string; color: string; points: number };
export type Member = Team & {
  sessionPoints: number;
  quizPoints: number;
  online: boolean;
  rtt: number;
  url: string;
  device: boolean;
};
export type Club = Team & {
  createdAt: string;
  archived: boolean;
  correct: number;
  wrong: number;
  attempts: number;
  sessions: number;
  quizzes: number;
};
export type Topic = { id: string; title: string; count: number };
export type Picked = { topicId: string; points: number };
export type Summary = { id: string; name: string; status: string };
export type Catalog = {
  teams: Club[];
  topics: Topic[];
  sessions: Summary[];
  history: {
    id: string;
    teamId: string;
    sessionId?: string;
    topicId?: string;
    delta: number;
    type: string;
    reason: string;
    createdAt: string;
    adminId: string;
  }[];
};
export type Session = Summary & {
  teams: Member[];
  topics: Topic[];
  quizzes: (Picked & { title: string; count: number; category: string })[];
  quizIndex: number;
  questionIndex: number;
  roundId: string;
  phase: string;
  question: Question | null;
  testing: boolean;
  tests: Record<string, number>;
  results: string | null;
  currentTeamId: string | null;
  winnerTeamId: string | null;
  wrongTeamId: string | null;
  quiz: {
    title: string;
    coverImage?: string | null;
    count: number;
    points: number;
  } | null;
  canUndo: boolean;
  awardedPoints: number;
  queue: { teamId: string; position: number; delay: number; status: string }[];
  displayOnline: boolean;
  displayStatus: DisplayStatus | null;
  displaySeen: boolean;
  displayRtt: number | null;
  displayUrl: string;
  media: {
    id: string;
    action: string;
    position?: number;
    duration?: number;
    muted: boolean;
    volume?: number;
    at: number;
  } | null;
};
export type Actions = {
  busy: boolean;
  error: string;
  run: (
    type: string,
    data?: Record<string, unknown>,
  ) => Promise<{ sessionId?: string } | null>;
};
