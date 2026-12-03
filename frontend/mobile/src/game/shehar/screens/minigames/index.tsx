import { type Riasec } from '../../assessment/types.ts';
import { type MiniGameProps } from './Shell.tsx';
import FixPipes from './FixPipes.tsx';
import FindClues from './FindClues.tsx';
import PaintMural from './PaintMural.tsx';
import RallyTeam from './RallyTeam.tsx';
import { HelpNeighbours, SortRecords } from './MatchGame.tsx';

/** One activity mini-game per kind of work. All are unscored and similar in length. */
export function MiniGame({ category, ...p }: MiniGameProps & { category: Riasec }) {
  switch (category) {
    case 'R': return <FixPipes {...p} />;
    case 'I': return <FindClues {...p} />;
    case 'A': return <PaintMural {...p} />;
    case 'S': return <HelpNeighbours {...p} />;
    case 'E': return <RallyTeam {...p} />;
    case 'C': return <SortRecords {...p} />;
  }
}
