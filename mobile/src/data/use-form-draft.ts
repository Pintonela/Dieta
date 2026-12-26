import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';

import { readDraft, writeDraft } from '@/data/snapshot-storage';
import { packDraft, unpackDraft, type Form } from '@/domain/form-draft';

/** Uma gravação por vez, na ordem: a mais nova fica por último. */
let writing: Promise<unknown> = Promise.resolve();
const keep = (content: string | null) => { writing = writing.then(() => writeDraft(content)).catch(() => {}); };

/** Guarda no aparelho o que está sendo respondido: o celular pode fechar a página ao trocar de app. `false` enquanto a cópia não foi lida. */
export function useFormDraft(screen: 'primeira' | 'avaliar', form: Form, at: number, setForm: Dispatch<SetStateAction<Form>>, setAt: (at: number) => void) {
  const [ready, setReady] = useState(false);
  const [restored, setRestored] = useState(false);
  const closed = useRef(false);
  const kept = useRef(false);
  const apply = useRef({ setForm, setAt });
  useEffect(() => { apply.current = { setForm, setAt }; });
  useEffect(() => {
    let active = true;
    writing.then(readDraft).catch(() => null).then((content) => {
      if (!active) return;
      const draft = unpackDraft(content, screen);
      if (draft) {
        kept.current = true;
        apply.current.setForm(draft.form);
        apply.current.setAt(draft.at);
        setRestored(true);
      }
      setReady(true);
    });
    return () => { active = false; };
  }, [screen]);
  useEffect(() => {
    if (!ready || closed.current) return;
    const content = packDraft(screen, form, at);
    // Apagou tudo o que tinha respondido: o rascunho sai também.
    if (content || kept.current) keep(content);
    kept.current = content !== null;
  }, [ready, screen, form, at]);
  /** Salvou ou desistiu: o rascunho sai do aparelho. */
  const drop = () => {
    closed.current = true;
    keep(null);
  };
  return { ready, restored, drop };
}
