// Print a reproducible, fully modeled example, including every game of featured pair zero.
import {engine, sim, loadScenario, cleanup} from '../analytics/runtime_loader.mjs';
const {dataset, models} = loadScenario(2018);
try {
  const config = {id:'example-2018-cle', team:'CLE', year:2018, mode:'historical',
    seed:'season-book-v1', now:'2026-12-01T00:00:00.000Z', modelVersion:models.version};
  const game = engine.autoComplete(engine.createGame(config,dataset),dataset,models);
  const pairs = Array.from({length:engine.ENSEMBLE_SIZE}, (_,i)=>
    sim.compactReplicate(sim.simulateReplicate(game,i,dataset,models),game.team));
  const results = sim.summarizeResults(game,pairs,dataset,models);
  console.log(JSON.stringify({config,engine:game.engineVersion,dataset:game.datasetVersion,
    scoring:game.scoringVersion,picks:game.selections,trades:game.trades,
    names:Object.fromEntries(dataset.prospects.map(p=>[p.id,p.name])),results}));
} finally { cleanup(); }
