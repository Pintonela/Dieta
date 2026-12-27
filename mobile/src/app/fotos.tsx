import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native';

import { TextField } from '@/components/form';
import { Alert, Button, Card, ConfirmButton, formatNumber, More, Muted, Screen, StateCard, useStyles, WithSnapshot } from '@/components/ui';
import { pickPhotos } from '@/data/pick-photos';
import { usePhotos } from '@/data/use-photos';
import { parseDate } from '@/domain/assessment';
import { formatDate, localDateKey, type OrbeSnapshot } from '@/domain/orbe-state';
import { firstAndLast, measuredOn, photoDays, PHOTOS_PER_DAY, timeBetween, type Photo } from '@/domain/photos';
import { radius, spacing, themed, useColors } from '@/theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/evolucao'));
const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : 'Não foi possível concluir.');
type Side = 'before' | 'after';

export default function PhotosScreen() {
  return (
    <Screen title="Minhas fotos" subtitle="Veja o quanto você já mudou" onBack={close}>
      <WithSnapshot>
        {(snapshot) => snapshot.source === 'cloud' ? <Photos snapshot={snapshot} />
          : <StateCard text="As fotos ficam na sua conta. Entre para ver e guardar." action="Entrar" onPress={() => router.push('/conectar')} />}
      </WithSnapshot>
    </Screen>
  );
}

function Photos({ snapshot }: { snapshot: OrbeSnapshot }) {
  const local = useLocal();
  const { data } = useLocalSearchParams<{ data?: string }>();
  const { status, photos, images, open, add, remove, refresh } = usePhotos();
  const [date, setDate] = useState(() => formatDate(typeof data === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : localDateKey()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Partial<Record<Side, string>>>({});
  const [selected, setSelected] = useState<string | null>(null);

  if (status === 'loading') return <StateCard busy text="Buscando suas fotos…" />;
  if (status === 'login') return <StateCard text="Sua sessão terminou." action="Entrar de novo" onPress={() => router.push('/conectar')} />;
  if (status === 'missing') return <StateCard text="As fotos ainda não foram ligadas no servidor." />;
  if (status === 'failed') return <StateCard text="Não foi possível buscar as fotos." action="Tentar de novo" onPress={() => void refresh()} />;

  const take = async (source: 'camera' | 'library') => {
    if (busy) return;
    setError(null);
    setBusy(true);
    const work = async () => {
      const day = parseDate(date);
      const room = PHOTOS_PER_DAY - photos.filter((photo) => photo.date === day).length;
      if (room < 1) throw new Error('Já existem 4 fotos nesta data.');
      const picked = await pickPhotos(source, room);
      if (picked.length) await add(day, picked);
    };
    try {
      await work();
    } catch (cause) {
      setError(messageOf(cause));
    }
    setBusy(false);
  };
  const erase = async (id: string) => {
    setError(null);
    try {
      await remove(id);
      setSelected(null);
    } catch (cause) {
      setError(messageOf(cause));
    }
  };

  const pair = firstAndLast(photos);
  const find = (side: Side) => photos.find(({ id }) => id === chosen[side]) ?? (pair ? pair[side] : null);
  const before = find('before');
  const after = find('after');
  const picture = (photo: Photo, large?: boolean) => <Picture key={photo.id} photo={photo} image={images[photo.id]} open={open} large={large} />;
  const choose = (side: Side, id: string) => { setChosen((all) => ({ ...all, [side]: id })); setSelected(null); };

  const adding = (
    <Card title="Adicionar fotos" help="Para comparar bem, use sempre o mesmo lugar, a mesma luz e a mesma distância. Dá para guardar de frente, de lado e de costas.">
      <TextField label="Data da foto (dia/mês/ano)" value={date} onChange={(value) => { setDate(value); setError(null); }} />
      <Button icon={{ ios: 'camera', android: 'photo_camera', web: 'photo_camera' }} label="Tirar foto" busy={busy} onPress={() => void take('camera')} />
      <Button variant="quiet" label="Escolher da galeria" disabled={busy} onPress={() => void take('library')} />
      <Alert>{error}</Alert>
      <Muted>Até {PHOTOS_PER_DAY} por data. Ficam só na sua conta e não são enviadas para a IA.</Muted>
    </Card>
  );

  return (
    <>
      {/* Quem acabou de salvar uma avaliação veio para adicionar a foto. */}
      {data ? adding : null}
      {before && after ? (
        <Card title="Antes e agora" help="O peso só aparece quando existe uma avaliação no mesmo dia da foto. Para comparar outras, toque em uma foto da lista abaixo.">
          <View style={local.pair}>
            <Shot title="Antes" photo={before} snapshot={snapshot}>{picture(before, true)}</Shot>
            <Shot title="Agora" photo={after} snapshot={snapshot}>{picture(after, true)}</Shot>
          </View>
          {before.date === after.date ? null : <Text style={local.between}>{timeBetween(before.date, after.date)} entre as duas</Text>}
        </Card>
      ) : (
        <Card title={photos.length ? 'Ótimo começo!' : 'Sua primeira foto'}>
          <Muted>{photos.length ? 'Na próxima avaliação, tire outra: o antes e agora aparece aqui.' : 'Ela vira o seu “antes”. Nas próximas avaliações, você compara com a atual.'}</Muted>
        </Card>
      )}
      {data ? null : adding}
      {photoDays(photos).map((day, index) => {
        const active = day.photos.find(({ id }) => id === selected);
        const content = (
          <>
            <View style={local.grid}>
              {day.photos.map((photo, position) => (
                <Pressable key={photo.id} accessibilityRole="radio" accessibilityLabel={`Foto ${position + 1} de ${formatDate(day.date)}`} accessibilityState={{ checked: photo.id === selected }} aria-checked={photo.id === selected}
                  onPress={() => setSelected(photo.id === selected ? null : photo.id)} style={[local.thumb, photo.id === selected && local.thumbOn]}>
                  {picture(photo)}
                </Pressable>
              ))}
            </View>
            {active ? (
              <>
                {pair ? <Button variant="quiet" label="Usar como antes" onPress={() => choose('before', active.id)} /> : null}
                {pair ? <Button variant="quiet" label="Usar como agora" onPress={() => choose('after', active.id)} /> : null}
                {active.from === 'app'
                  ? <ConfirmButton label="Apagar foto" confirm="Apagar de vez" explanation="A foto sai da sua conta. Não dá para desfazer." onConfirm={() => void erase(active.id)} />
                  : <Muted>Esta foto foi guardada pelo site. Para apagar, use o site.</Muted>}
              </>
            ) : null}
          </>
        );
        return index === 0 ? <Card key={day.date} title={formatDate(day.date)}>{content}</Card>
          : <Card key={day.date}><More label={`${formatDate(day.date)} (${day.photos.length})`}>{content}</More></Card>;
      })}
    </>
  );
}

function Shot({ title, photo, snapshot, children }: { title: string; photo: Photo; snapshot: OrbeSnapshot; children: React.ReactNode }) {
  const styles = useStyles();
  const local = useLocal();
  const weight = measuredOn(snapshot.measurements, photo.date)?.weight ?? null;
  return (
    <View style={local.shot}>
      <Text style={local.title}>{title}</Text>
      {children}
      <Text style={styles.small}>{formatDate(photo.date)}</Text>
      {weight === null ? null : <Text style={styles.body}>{formatNumber(weight, 1)} kg</Text>}
    </View>
  );
}

function Picture({ photo, image, open, large }: { photo: Photo; image: string | null | undefined; open: (id: string) => Promise<void>; large?: boolean }) {
  const local = useLocal();
  const colors = useColors();
  useEffect(() => { void open(photo.id); }, [open, photo.id]);
  return (
    <View style={[local.frame, large && local.frameLarge]}>
      {image ? <Image source={{ uri: image }} resizeMode={large ? 'contain' : 'cover'} style={local.image} accessibilityLabel={`Foto de ${formatDate(photo.date)}`} />
        : image === null ? <Text accessibilityRole="button" onPress={() => void open(photo.id)} style={local.retry}>Não abriu. Toque para tentar de novo.</Text> : <ActivityIndicator color={colors.progress} />}
    </View>
  );
}

const useLocal = themed((colors) => ({
  retry: { color: colors.text, fontSize: 16, padding: spacing.md, textAlign: 'center' },
  pair: { flexDirection: 'row', gap: spacing.sm },
  shot: { flex: 1, gap: spacing.xs, alignItems: 'center' },
  title: { color: colors.text, fontSize: 17, fontWeight: '700' },
  between: { color: colors.text, fontSize: 16, fontWeight: '600', textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  thumb: { width: '47%', borderRadius: radius.md, borderWidth: 3, borderColor: 'transparent' },
  thumbOn: { borderColor: colors.progress },
  frame: { width: '100%', aspectRatio: 3 / 4, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.track, alignItems: 'center', justifyContent: 'center' },
  frameLarge: { aspectRatio: 9 / 16 },
  image: { width: '100%', height: '100%' },
}));
