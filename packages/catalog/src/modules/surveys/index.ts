import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedSurveys } from './seed';

/** M19 Surveys. */
export default defineModule({
  id: 'surveys',
  ref: 'M19',
  name: 'Surveys',
  description: 'Collect feedback with branching questionnaires.',
  synonyms: ['survey', 'questionnaire', 'feedback', 'nps', 'csat', 'poll', 'satisfaction'],
  actions: [
    a.createSurvey, a.getSurvey, a.listSurveys, a.addSurveyQuestion, a.updateSurveyQuestion,
    a.setQuestionBranching, a.publishSurvey, a.closeSurvey, a.submitSurveyResponse, a.surveyResponseSummary,
  ],
  seed: seedSurveys,
});
