import { Platform, TurboModuleRegistry } from 'react-native';
import type * as HealthConnect from 'react-native-health-connect';

import { healthWindows, measuredTotal, type HealthDay, type HealthStatus } from '@/domain/health';

const PERMISSIONS = (['Steps', 'SleepSession', 'ActiveCaloriesBurned'] as const).map((recordType) => ({ accessType: 'read' as const, recordType }));

/** O Expo Go e o iPhone não trazem o módulo. Conferir antes evita que carregar a biblioteca derrube o app. */
export const healthSupported = Platform.OS === 'android' && TurboModuleRegistry.get('HealthConnect') !== null;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const library = () => require('react-native-health-connect') as typeof HealthConnect;

const someGranted = (granted: { recordType?: string }[]): HealthStatus => (PERMISSIONS.some(({ recordType }) => granted.some((entry) => entry.recordType === recordType)) ? 'ready' : 'ask');

export async function healthStatus(): Promise<HealthStatus> {
  if (!healthSupported) return 'off';
  const { getGrantedPermissions, getSdkStatus, initialize, SdkAvailabilityStatus } = library();
  const sdk = await getSdkStatus();
  if (sdk === SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) return 'install';
  if (sdk !== SdkAvailabilityStatus.SDK_AVAILABLE || !(await initialize())) return 'off';
  return someGranted(await getGrantedPermissions());
}

/** Só leitura: o Norbi nunca grava no Health Connect. */
export async function askHealth(): Promise<HealthStatus> {
  return someGranted(await library().requestPermission(PERMISSIONS));
}

export const openHealthSettings = () => library().openHealthConnectSettings();

/** A soma do Health Connect já junta celular e relógio sem contar duas vezes. Um tipo negado fica ausente. */
export async function readHealth(now = new Date()): Promise<HealthDay[]> {
  const { aggregateRecord } = library();
  const filter = ([start, end]: readonly [Date, Date]) => ({ operator: 'between' as const, startTime: start.toISOString(), endTime: end.toISOString() });
  return Promise.all(healthWindows(now).map(async ({ date, day, night }) => {
    const [steps, sleep, active] = await Promise.all([
      aggregateRecord({ recordType: 'Steps', timeRangeFilter: filter(day) }).catch(() => null),
      aggregateRecord({ recordType: 'SleepSession', timeRangeFilter: filter(night) }).catch(() => null),
      aggregateRecord({ recordType: 'ActiveCaloriesBurned', timeRangeFilter: filter(day) }).catch(() => null),
    ]);
    const seconds = measuredTotal(sleep?.SLEEP_DURATION_TOTAL, sleep?.dataOrigins, 86_400);
    return {
      date, steps: measuredTotal(steps?.COUNT_TOTAL, steps?.dataOrigins, 200_000), sleepMinutes: seconds === null ? null : Math.round(seconds / 60),
      activeKcal: measuredTotal(active?.ACTIVE_CALORIES_TOTAL?.inKilocalories, active?.dataOrigins, 20_000),
    };
  }));
}
