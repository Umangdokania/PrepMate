import { z } from "zod";
export const categories = [
  "Technical",
  "Coding",
  "SQL",
  "Communication",
  "Behavioral",
  "HR",
  "System design",
  "Aptitude",
  "Resume",
  "Project",
  "Managerial",
  "Placement",
  "Custom",
] as const;
export const employers = [
  "Google",
  "Microsoft",
  "Amazon",
  "Meta",
  "Apple",
  "Infosys",
  "TCS",
  "Wipro",
  "Accenture",
  "Deloitte",
  "IBM",
  "Adobe",
  "Oracle",
  "Capgemini",
  "Startup",
];
const short = z.string().trim().max(160);
export const profileSchema = z.object({
  name: short.min(1),
  role: short.min(1),
  company: short,
  education: short,
  college: short,
  degree: short,
  specialization: short,
  year: short,
  experience: short,
  employment: short,
  skills: z.string().max(1000),
  languages: short,
  interests: short,
  history: short,
  language: short,
  goals: z.string().max(1000),
  minutes: z.number().int().min(5).max(480),
  targetDate: z.union([z.literal(""), z.iso.date()]),
});
export type Profile = z.infer<typeof profileSchema>;
export const configSchema = z.object({
  role: short.min(1),
  company: short,
  category: z.enum(categories),
  difficulty: z.enum([
    "Beginner",
    "Intermediate",
    "Advanced",
    "Expert",
    "Adaptive",
  ]),
  style: z.enum(["Friendly", "Professional", "Strict", "Panel", "Rapid-fire"]),
  mode: z.enum(["Practice", "Assessment"]),
  engine: z.enum(["workshop", "ai"]),
  duration: z.number().int().min(5).max(180),
  autoLessons: z.boolean().default(false),
  retainTranscript: z.boolean().default(true),
  includeBoth: z.boolean().optional(),
  resumeId: z.uuid().optional(),
  documentId: z.uuid().optional(),
  focus: short.optional(),
  experience: short.default("Student"),
  language: short.default("English"),
});
export type Config = z.infer<typeof configSchema> & {
  provider?: string;
  model?: string;
};
export type Question = {
  alternate?: Question;
  id: string;
  skill: string;
  text: string;
  kind?: "code" | "sql" | "discussion";
  sampleInput?: string;
  sampleOutput?: string;
  options?: string[];
};
export const evaluationSchema = z.object({
  score: z.number().int().min(0).max(100),
  rationale: z.string().min(1).max(1600),
  quote: z.string().min(1).max(1000),
  missing: z.string().max(800),
  example: z.string().max(1500),
});
export type Evaluation = z.infer<typeof evaluationSchema>;
export type Turn = {
  id: string;
  question: Question;
  answer: string;
  evaluation: Evaluation | null;
  skipped: boolean;
};
export type Report = {
  readiness?: {score: number | null; coverage: number; sessions: number};
  attempted: number;
  skipped: number;
  score: number | null;
  rubric: string;
  skills: { skill: string; score: number; count: number }[];
};
export type Interview = {
  paused_ms?: number;
  id: string;
  config: Config;
  state: "active" | "paused" | "reported";
  current_question: Question | null;
  report: Report | null;
  created_at: string;
  updated_at: string;
  practical?: { id: string; kind: string; result: Record<string, unknown> }[];
  turns?: Turn[];
};
export type LessonContent = {
  explanation: string;
  example: string;
  exercise: string;
  choices: string[];
  correct: number;
  feedback: string;
};
export type Lesson = {
  generation_state: string;
  attempts?: number;
  passed?: number;
  id: string;
  skill: string;
  due_on: string;
  completed_at: string | null;
  interview_id: string;
  content: Omit<LessonContent, "correct" | "feedback">;
};
export type Skill = {
  skill: string;
  role: string;
  rubric: string;
  score: number;
  previous: number | null;
  count: number;
};
export type Doc = {
  analysis?: import("../../apps/api/analysis").DocumentAnalysis;
  id: string;
  kind: "resume" | "job";
  name: string;
  body: string;
  approved: boolean;
};
export type Connection = {
  mode: string;
  provider: string;
  model: string;
  token_limit?: number;
  preferences?: Record<string,string>;
  connected_at: string;
  allowed: boolean;
};
export type Workspace = {
  managedDefault: { provider: string; model: string } | null;
  budget?: {reported:number; estimated:number; pending:number; limit:number; remaining:number};
  usageDetails: { priced: number; cost: number | null; calls: number };
  monaco: boolean;
  openRouterAuth: boolean;
  admin: boolean;
  preferences: { reminders: boolean; timezone: string };
  readiness: {
    score: number | null;
    coverage: number;
    count: number;
    sessions: number;
    assessed: string[];
    missing: string[];
    confidence: string;
  };
  companies: {
    name: string;
    industry: string;
    overview: string;
    source: string | null;
    verified_on: string;
  }[];
  email: string;
  profile: Profile | null;
  interviews: Interview[];
  documents: Doc[];
  activity: {date:string; count:number}[];
  lessons: Lesson[];
  skills: Skill[];
  connection: Connection | null;
  usage: number;
  managed: string[];
  local: boolean;
  byok: string[];
  code: boolean;
  mentor: { question: string; answer: string }[];
  submissions: {
    id: string;
    kind: string;
    source: string;
    result: Record<string, unknown>;
  }[];
};
export class Problem extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
