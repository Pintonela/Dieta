import { Guide } from '@/components/exercise-guide';
import { More } from '@/components/ui';
import { findInLibrary, getLibrary } from '@/data/use-library';

/** Durante o treino: a explicação do exercício sem sair da tela. Sem ela na lista aberta, não aparece. */
export function ExerciseGuide({ exercise: { templateId, title } }: { exercise: { templateId: string; title: string } }) {
  const guide = getLibrary().find(({ id }) => id === templateId) ?? findInLibrary({ title, equipment: null });
  return guide ? <More label="Como fazer este exercício"><Guide guide={guide} /></More> : null;
}
