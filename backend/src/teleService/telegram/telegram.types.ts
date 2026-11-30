import type { Context } from 'telegraf';
import type { UploadQuestionType } from '../types';

export type ConversationStep =
  | 'AWAITING_TYPE'
  | 'AWAITING_ANSWER'
  | 'CONFIRMING'
  | 'UPLOADING_IN_PROGRESS' // lock against double-tap race — cleared by clearUploadFlow
  | 'CREATING_CHAPTER'      // waiting for user to type a new chapter name
  | 'CREATING_TOPIC'        // waiting for user to type a new topic name
  | 'PAPER_AWAITING_PHOTO'  // /paper: question chosen, waiting for its photo
  | 'PAPER_AWAITING_TYPE'   // /paper: photo received, waiting for the question type
  | 'PAPER_AWAITING_ANSWER' // /paper: type chosen, waiting for the answer
  | 'PAPER_CONFIRMING'      // /paper: everything given, waiting for Save
  | 'PAPER_UPLOADING';      // /paper: lock against double-tap, like UPLOADING_IN_PROGRESS

export interface TelegramSession {
  // Cached teacher identity — populated on first auth, persists in session
  teacherId?: string;

  // Context selection — persists until teacher changes it
  subjectId?:   string;
  subjectName?: string;
  chapterId?:   string;
  chapterName?: string;
  topicId?:     string;
  topicName?:   string;

  // Active upload flow — cleared after Upload / Cancel
  step?:           ConversationStep;
  fileId?:         string;
  fileUniqueId?:   string;
  questionType?:   UploadQuestionType;
  correctAnswer?:  string;

  // /paper mode — filling the picture questions of an uploaded paper (photo,
  // type, answer; the last two reuse questionType / correctAnswer above).
  // While paperId is set, photos go to the paper, not the question bank.
  paperId?:             string;
  paperName?:           string;
  paperQuestionId?:     string;
  paperQuestionNumber?: number;

  // Pagination cursors
  subjectPage?: number;
  chapterPage?: number;
  topicPage?:   number;
}

// Telegraf context augmented with our session
export interface BotContext extends Context {
  session: TelegramSession;
}
