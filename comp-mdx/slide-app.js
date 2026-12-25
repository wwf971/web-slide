// The key this package names itself with at the services of a backend, where its page has one
// (doc/slide-product.md): what the conversations of the assistant are filed under (docPage), the app a
// model is asked from (a key group limited to apps answers by it), and the space of the storage service
// the projects of an account are kept in. One key for all of them.
export const SLIDE_APP = 'slide';
// the partitions of the object holding projects and page templates (type.yaml): what the package brings,
// what a person keeps (bound to a storage point of the page in the product), what is tried out
export const SLIDE_PARTITION_EXAMPLE = 'example';
export const SLIDE_PARTITION_OWN = 'real';
// Persisted asset IDs in type.yaml. Changing these hides existing account items.
export const SLIDE_KIND_PROJECT = 'deck';
export const SLIDE_KIND_TEMPLATE = 'template';
