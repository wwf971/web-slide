import { observer } from 'mobx-react-lite';
import { SwitchSceneStill } from '../slide-external.js';
import { slideSwitchRegistry } from '../kind/slide-registry.js';
import { t } from '../i18n/slide-i18n.js';

// Every page at once, each a still of it under its section: a click goes there. Laid over the stage of a play,
// and over the page of a project read (className is-read: on the ground of the app, not the dark of a play).
//   store      the scenes of the project        pageList, pageAt   its pages, the one shown
//   onChoose(index)                          ratio              the shape of a page
export const SlideOverview = observer(function SlideOverview({ store, pageList, pageAt, onChoose, config, ratio, className = '' }) {
	const width = 300;
	const height = Math.round(width / ratio);
	let sectionBefore = null;
	return (
		<div className={`slide-overview ${className}`} role="dialog" aria-label={t('Every page at once')}>
			<div className="slide-overview-grid">
				{pageList.map((page, index) => {
					const head = page.sectionPath !== sectionBefore && page.sectionLabel ? <h3 key={`section:${page.sectionPath}`} className="slide-overview-section">{page.sectionLabel}</h3> : null;
					sectionBefore = page.sectionPath;
					return [head, (
						<div key={page.path} role="button" tabIndex={0} className="slide-overview-tile" aria-current={index === pageAt ? 'page' : undefined} onClick={() => onChoose(index)}
							onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); onChoose(index); } }}>
							<SwitchSceneStill store={store} path={page.path} width={width} height={height} config={config} registry={slideSwitchRegistry} />
							<span className="slide-overview-label"><span className="slide-overview-number">{index + 1}</span>{page.label}</span>
						</div>
					)];
				})}
			</div>
		</div>
	);
});
