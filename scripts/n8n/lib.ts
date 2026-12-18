// Library bundled into the ShelfNotes n8n Code nodes (see build.mjs). The
// n8n sandbox does not keep esbuild's getter-based exports, so the entry hands
// back a plain object through a variable the Code node declares.
import {
  StepError, toWire, readChatResponse, decode, embeddingChunks, readEmbeddings,
  checkFieldwork, fieldworkStage1, fieldworkStage2, fieldworkAssemble, scoreBatch,
  checkAnalysis, analyseStudy, askSelect, askRequests, askCollect, askSummaryRequest, askFinish,
  scoreShopper, compareHumans, emptyUsage, designCheckRequests, designCheckRead, redesignRequests, redesignRead, competitorSearches, competitorDbCandidates, competitorWebRequest, competitorWebPages, competitorFromPage, competitorChecks, competitorRank,
} from "../../src/lib/engine/pipeline";
import { embedStore } from "./llm-shim";

declare let __shelfnotes: unknown;
__shelfnotes = {
  StepError, toWire, readChatResponse, decode, embeddingChunks, readEmbeddings,
  checkFieldwork, fieldworkStage1, fieldworkStage2, fieldworkAssemble, scoreBatch,
  checkAnalysis, analyseStudy, askSelect, askRequests, askCollect, askSummaryRequest, askFinish,
  scoreShopper, compareHumans, emptyUsage, embedStore, designCheckRequests, designCheckRead, redesignRequests, redesignRead, competitorSearches, competitorDbCandidates, competitorWebRequest, competitorWebPages, competitorFromPage, competitorChecks, competitorRank,
};
