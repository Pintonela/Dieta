import { Norbi, type Scene } from '@/components/norbi';

/** O Norbi fazendo o que a tela pede. */
export const NorbiScene = ({ scene, size = 112 }: { scene: Scene; size?: number }) => <Norbi scene={scene} size={size} />;
