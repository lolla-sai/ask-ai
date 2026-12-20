import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedPipelines } from './seed';

/** M05 Pipelines. */
export default defineModule({
  id: 'pipelines',
  ref: 'M05',
  name: 'Pipelines',
  description: 'Configure the stages and rules for sales pipelines.',
  synonyms: ['pipeline', 'stage', 'sales process', 'funnel stage', 'win probability', 'forecast'],
  actions: [
    a.createPipeline, a.getPipeline, a.listPipelines, a.renamePipeline, a.archivePipeline,
    a.addStage, a.renameStage, a.reorderStages, a.removeStage, a.setStageProbability,
  ],
  seed: seedPipelines,
});
