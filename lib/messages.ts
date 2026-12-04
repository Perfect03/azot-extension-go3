import { defineMessages } from 'azot';

export const messages = defineMessages({
  en: {
    authorization: 'Sign in',
    signIn: 'Open {url}, enter code {code} for {domain}, then press OK.',
    signInRequired: 'Sign in to Go3 in extension settings.',
    signInRequiredFor: 'Sign in to Go3 ({domain}) to download this content.',
    chooseDomain: 'Enter the Go3 country you want to sign in to.',
    domainField: 'Country',
    invalidDomain: 'Unknown Go3 country. Use ee, lt or lv.',
    activationFailed: 'Go3 activation failed. Please try again.',
    activationFailedFor: 'Go3 ({domain}) activation failed. Please try again.',
    requestFailed: 'Go3 request failed (HTTP {status})',
    invalidResponse: 'Go3 returned an invalid response',
    contentMissing: 'Go3 content was not found',
    playbackMissing: 'Go3 did not provide a playback manifest',
  },
  ru: {
    authorization: 'Вход в аккаунт',
    signIn: 'Откройте {url}, введите код {code} для {domain} и нажмите «ОК».',
    signInRequired: 'Войдите в Go3 в настройках расширения.',
    signInRequiredFor: 'Войдите в Go3 ({domain}), чтобы скачать этот контент.',
    chooseDomain: 'Укажите страну Go3, в которую нужно войти.',
    domainField: 'Страна',
    invalidDomain: 'Неизвестная страна Go3. Используйте ee, lt или lv.',
    activationFailed: 'Не удалось активировать Go3. Попробуйте ещё раз.',
    activationFailedFor: 'Не удалось активировать Go3 ({domain}). Попробуйте ещё раз.',
    requestFailed: 'Ошибка запроса к Go3 (HTTP {status})',
    invalidResponse: 'Go3 вернул некорректный ответ',
    contentMissing: 'Контент Go3 не найден',
    playbackMissing: 'Go3 не вернул манифест воспроизведения',
  },
});
