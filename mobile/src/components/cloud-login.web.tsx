import { Muted } from '@/components/ui';

export function CloudLogin(_: { onResponse: (body: string) => void }) {
  return <Muted>O login na nuvem funciona só no celular. Aqui, use a importação de backup.</Muted>;
}
