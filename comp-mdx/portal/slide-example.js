// The example projects as the app brings them (example/project/), part of the app itself and read when one is asked for.
// The examples listed on Home are items of the object: where the page writes its own files they can be changed or
// removed there. A new project made from one of these (Home: New from an example) is always as the app brings it.
//   [{ key (the base name of its file), title, textGet() -> the project, yaml }]   in the order of example/order.yaml
export const SLIDE_EXAMPLE_LIST = [
	{ key: 'tour', title: 'A tour of Slides', textGet: () => import('../../example/project/tour.yaml?raw').then(module => module.default) },
	{ key: 'self-introduction', title: 'Self-introduction', textGet: () => import('../../example/project/self-introduction.yaml?raw').then(module => module.default) },
	{ key: 'project-talk', title: 'Making search feel instant', textGet: () => import('../../example/project/project-talk.yaml?raw').then(module => module.default) },
	{ key: 'last-copy', title: 'The last copy', textGet: () => import('../../example/project/last-copy.yaml?raw').then(module => module.default) },
	{ key: 'self-jp', title: '自己紹介の例', textGet: () => import('../../example/project/self-jp.yaml?raw').then(module => module.default) },
];
