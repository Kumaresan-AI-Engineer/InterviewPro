// Shared API types. These mirror the FastAPI responses (see backend/app/modules/*).

export type Role = "admin" | "reviewer" | "employee";
export type Difficulty = "Easy" | "Medium" | "Hard";
export type ReviewStatus = "pending" | "needs_review" | "approved" | "rejected" | "published";
export type InterviewStatus = "selected" | "rejected" | "in_progress" | "offer_declined" | "pending";
export type QuestionKind = "reported" | "practice";

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  designation?: string;
  avatar_color?: string;
  developer_id?: string | null;
  initials: string;
  organization?: { id: string; name: string; slug: string };
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

export interface CompanyStats {
  developers: number;
  attempts: number;
  questions: number;
  last_interview_date: string | null;
  last_developer: string | null;
  top_topics: string[];
}
export interface Company {
  id: string;
  name: string;
  slug: string;
  industry: string;
  description?: string;
  headquarters?: string;
  size?: string;
  website?: string;
  color: string;
  stats: CompanyStats;
  topic_breakdown?: { topic: string; count: number }[];
  difficulty_breakdown?: { difficulty: string; count: number }[];
}
export interface CompanyRef { id: string; name: string; color?: string | null; industry?: string | null }
export interface DeveloperRef { id: string; name: string; avatar_color?: string | null }

export interface Developer {
  id: string;
  name: string;
  email?: string | null;
  designation: string;
  experience_years: number;
  skills: string[];
  bio?: string;
  location?: string;
  avatar_color: string;
  stats: { interviews: number; companies: number; questions: number; last_interview_date: string | null };
  companies?: CompanyRef[];
}
export interface DeveloperDetail extends Developer {
  companies: (CompanyRef & { attempts: number })[];
  top_topics: { topic: string; count: number }[];
  recent_activity: ActivityItem[];
}
export interface ActivityItem {
  session_id: string;
  developer?: DeveloperRef;
  company: CompanyRef;
  job_role: string;
  interview_date: string;
  status: InterviewStatus;
  attempt_number: number;
}

export interface GraphRound { id: string; round_number: number; name: string; type?: string; question_count: number }
export interface GraphAttempt {
  id: string; attempt_number: number; job_role: string; interview_date: string; status: InterviewStatus; question_count: number; rounds: GraphRound[];
}
export interface GraphDeveloper {
  developer: { id: string; name: string; designation?: string; experience_years?: number; avatar_color?: string; skills: string[] };
  attempts: GraphAttempt[];
  total_questions: number;
  total_rounds: number;
  last_interview_date: string | null;
  latest_role: string | null;
}
export interface CompanyGraph { company: Company; developers: GraphDeveloper[] }

export interface SourceRef { turn_index: number; excerpt: string }
export interface Question {
  id: string;
  question_text: string;
  original_answer: string | null;
  improved_answer: string | null;
  topic: string;
  difficulty: Difficulty;
  round_number: number;
  round_name?: string;
  round_type?: string;
  number: number;
  kind: QuestionKind;
  is_coding: boolean;
  follow_ups: string[];
  confidence: number;
  review_status: ReviewStatus;
  review_flags?: string[];
  is_duplicate?: boolean;
  similarity?: number | null;
  canonical_id: string;
  source_ref?: SourceRef;
  job_role?: string;
  interview_date?: string;
  session_id: string;
  company: { id: string; name: string; color?: string; slug?: string };
  developer: { id: string; name: string; avatar_color?: string };
  bookmarked?: boolean;
  occurrences?: number;
  occurrence_companies?: number;
  attempt_number?: number;
  match_score?: number;
  edited?: boolean;
  extraction_mode?: string;
  review_note?: string | null;
}
export interface QuestionDetail extends Question {
  session: { id: string; job_role?: string; interview_date?: string; attempt_number?: number };
  occurrence_list: { question_id: string; company: CompanyRef; developer: { id: string; name?: string }; interview_date?: string; round_name?: string; attempt_number?: number }[];
  similar: (Question & { similarity: number })[];
}
export interface QuestionList extends Paged<Question> {
  search_mode: string;
  facets: { topic?: Record<string, number>; difficulty?: Record<string, number> };
}
export interface FrequentQuestion {
  canonical_id: string; sample_question_id: string; text: string; topic: string; difficulty: Difficulty; occurrences: number; bookmarked: boolean; companies: CompanyRef[];
}

export interface HistoryRound { id: string; round_number: number; name: string; type?: string; questions: Question[] }
export interface HistorySession {
  id: string;
  company: CompanyRef;
  attempt_number: number;
  job_role: string;
  interview_date: string;
  experience_level?: string;
  status: InterviewStatus;
  rounds_count: number;
  question_total: number;
  rounds: HistoryRound[];
  source: { kind: string; url?: string | null; filename?: string | null; fetch_status?: string } | null;
}

export interface JobStage { key: string; label: string; status: "pending" | "running" | "done"; started_at?: string | null; finished_at?: string | null }
export interface ExtractionStats {
  total_questions: number; reported: number; practice: number; rounds: number; topics: string[]; duplicates: number; needs_review: number;
  dropped?: { question: string; reason: string }[];
}
export interface ExtractionJob {
  id: string;
  status: "queued" | "running" | "completed" | "completed_empty" | "failed";
  stage: string;
  progress: number;
  stages: JobStage[];
  stage_labels: { key: string; label: string }[];
  mode?: string;
  provider?: string;
  model?: string;
  embedding_model?: string;
  ai_disclosure?: string;
  error?: string | null;
  error_code?: string;
  needs_fallback?: boolean;
  warning?: string | null;
  requires_review?: boolean;
  runner?: string;
  method?: string;
  stats?: ExtractionStats;
  created_at: string;
  session: { id: string; job_role: string; interview_date: string } | null;
  company: CompanyRef | null;
  developer?: { id: string; name: string };
  node_log?: { node: string; detail: string; at: string }[];
}
export interface ExtractionResults {
  job: ExtractionJob;
  session: { id: string; job_role: string; interview_date: string; experience_level: string; status: InterviewStatus; attempt_number: number };
  company: Company;
  developer: Developer;
  source: { kind: string; url?: string | null; filename?: string | null; fetch_status?: string; char_count?: number };
  rounds: { id: string; round_number: number; name: string; type?: string; questions: Question[] }[];
  questions: Question[];
  stats: ExtractionStats & { by_status: Record<string, number>; published: number; approved: number; rejected: number; pending: number };
  can_review: boolean;
}

export interface Taxonomy { topics: string[]; difficulties: Difficulty[]; round_types: string[]; statuses: InterviewStatus[]; experience_levels: string[] }

export interface SystemStatus {
  app: string;
  environment: string;
  database: { mode: "mongodb" | "memory"; persistent: boolean; detail: string };
  queue: { mode: "celery" | "inprocess" };
  llm: { provider: string; model: string; demo_mode: boolean; requested: string; note: string };
  embeddings: { model: string; demo_mode: boolean };
  sso: { configured: boolean; provider_name: string };
}

export interface PrepGuide {
  company: CompanyRef;
  empty: boolean;
  total_questions?: number;
  role_match: boolean;
  job_role?: string | null;
  basis?: { questions: number; interviews: number; unique_questions: number };
  method?: string;
  frequent_questions?: PrepQuestion[];
  topics?: { topic: string; count: number; share: number; priority: "High" | "Medium" | "Low" }[];
  rounds?: { type: string; count: number; share: number }[];
  coding_problems?: PrepQuestion[];
  system_design?: PrepQuestion[];
  recommended_order?: { order: number; topic: string; question_count: number; est_hours: number; tier: number; why: string }[];
  progress?: { completed: number; total: number; percent: number };
}
export interface PrepQuestion {
  canonical_id: string; question_id: string; text: string; topic: string; difficulty: Difficulty; occurrences: number; rounds: string[]; is_coding?: boolean;
  completed: boolean; bookmarked: boolean; note?: string | null;
}
export interface PrepProgress {
  summary: { total: number; completed: number; percent: number; bookmarks: number };
  topics: { topic: string; total: number; completed: number; percent: number; mock_score: number | null; strength: number }[];
  weak_topics: string[];
  items: { question_id: string; completed: boolean; note?: string | null }[];
}

export interface MockQuestion { index: number; text: string; topic: string; difficulty: Difficulty; round_type?: string; origin: "mock_practice"; source_question_id: string; reference_answer?: string | null }
export interface AnswerEvaluation {
  technical_correctness: number; completeness: number; explanation_quality: number; problem_solving: number; feedback: string; suggestions: string[]; mode: string;
}
export interface MockEvaluation {
  overall_score: number;
  dimensions: { technical_correctness: number; completeness: number; explanation_quality: number; problem_solving: number };
  per_question: { index: number; text: string; topic: string; difficulty: Difficulty; answer: string; reference_answer?: string | null; score: number; evaluation: AnswerEvaluation }[];
  weak_topics: string[];
  suggestions: string[];
  answered: number;
  total: number;
  mode: string;
  overall_feedback: string;
  disclosure: string;
}
export interface MockInterview {
  id: string;
  company_id: string;
  company_name: string;
  job_role: string;
  difficulty: string;
  round_type?: string | null;
  question_count: number;
  requested_count: number;
  scope: string;
  status: "in_progress" | "completed";
  answered: number;
  questions: MockQuestion[];
  answers?: { index: number; answer: string }[];
  evaluation?: MockEvaluation;
  origin_note: string;
  created_at: string;
  overall?: number;
}

export interface Overview {
  totals: { questions: number; interviews: number; developers: number; companies: number };
  by_topic: { name: string; value: number }[];
  by_difficulty: { name: string; value: number }[];
  by_round: { name: string; value: number }[];
  top_questions: { question: string; topic: string; count: number; companies: number }[];
  by_company: { name: string; value: number; color?: string }[];
  timeline: { month: string; interviews: number; questions: number }[];
  by_role: { name: string; value: number }[];
  difficulty_by_topic: ({ name: string } & Record<Difficulty, number>)[];
}

export interface Dashboard {
  stats: Record<"companies" | "developers" | "interviews" | "questions", { value: number; delta: number }>;
  recent_submissions: { job_id: string; status: string; created_at: string; company: CompanyRef; developer?: string; job_role?: string; questions?: number; mode?: string }[];
  frequent_questions: { canonical_id: string; question_id: string; text: string; topic: string; difficulty: Difficulty; occurrences: number; companies: number }[];
  popular_companies: { id: string; name: string; industry?: string; color?: string; questions: number; attempts: number; developers: number }[];
  topic_distribution: { name: string; value: number }[];
  timeline: { month: string; interviews: number; questions: number }[];
  recent_activity: ActivityItem[];
}

export interface Notification { id: string; title: string; body: string; created_at: string; href: string }

export interface SearchResults {
  companies: { id: string; name: string; industry?: string; color?: string }[];
  developers: { id: string; name: string; designation?: string; avatar_color?: string }[];
  questions: { id: string; question_text: string; topic: string; difficulty: Difficulty; company_id: string; company_name?: string; match_score: number }[];
  mode: string;
}

export interface Member { id: string; name: string; email: string; role: Role; is_active: boolean; designation?: string; last_login?: string; avatar_color?: string }
