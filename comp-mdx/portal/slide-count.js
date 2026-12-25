import { t } from '../i18n/slide-i18n.js';

export const projectCountText = count => count === 1 ? t('1 project') : t('{count} projects', { count });
export const pageCountText = count => count === 1 ? t('1 page') : t('{count} pages', { count });
