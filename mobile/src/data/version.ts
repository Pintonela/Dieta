import { Platform } from 'react-native';

import { versionOf } from '@/domain/how-to';

/** Em qual versão a pessoa está: iPhone, outro navegador ou app Android. */
export const version = versionOf(Platform.OS);
