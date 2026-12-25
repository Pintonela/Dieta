import { Norbi, type Scene } from '@/components/norbi';
import { useOrbe } from '@/data/orbe-provider';
import { trainedWeeks } from '@/domain/consistency';
import { stageOf } from '@/domain/norbi-art';

/** O Norbi fazendo o que a tela pede, na mesma fase do ajudante flutuante. */
export function NorbiScene({ scene, size = 112 }: { scene: Scene; size?: number }) {
  const { training, snapshot } = useOrbe();
  return <Norbi scene={scene} size={size} stage={stageOf(trainedWeeks(training, snapshot?.measurements[0]).trained)} />;
}
