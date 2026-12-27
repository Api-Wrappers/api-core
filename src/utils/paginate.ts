export interface PaginateOptions<TPage, TItem, TCursor> {
	/** Cursor for the first page: a page number, an offset, or a token. */
	start: TCursor;
	fetchPage: (cursor: TCursor) => Promise<TPage>;
	getItems: (page: TPage) => readonly TItem[];
	/** Cursor for the page after this one, or `undefined` when it was the last. */
	getNext: (page: TPage, cursor: TCursor) => TCursor | undefined;
	/** Stop after this many items. */
	maxItems?: number;
}

/** Iterates over items. Use {@link Paginator.pages} to iterate over pages. */
export interface Paginator<TPage, TItem> extends AsyncIterable<TItem> {
	pages(): AsyncIterable<TPage>;
	/** Collects every item into an array. */
	all(): Promise<TItem[]>;
}

/**
 * Walks a paged endpoint, fetching each page only when it is needed.
 *
 * @example
 * ```ts
 * const movies = paginate({
 *   start: 1,
 *   fetchPage: (page) => client.get<MoviePage>("/movies", { query: { page } }),
 *   getItems: (page) => page.results,
 *   getNext: (page, number) => (number < page.total ? number + 1 : undefined),
 * });
 * for await (const movie of movies) console.log(movie.title);
 * ```
 */
export function paginate<TPage, TItem, TCursor>(
	options: PaginateOptions<TPage, TItem, TCursor>,
): Paginator<TPage, TItem> {
	const { start, fetchPage, getItems, getNext } = options;
	const maxItems = options.maxItems ?? Number.POSITIVE_INFINITY;

	async function* pages(): AsyncGenerator<TPage> {
		let cursor: TCursor | undefined = start;
		let seen = 0;
		while (cursor !== undefined && seen < maxItems) {
			const page: TPage = await fetchPage(cursor);
			yield page;
			seen += getItems(page).length;
			cursor = getNext(page, cursor);
		}
	}

	async function* items(): AsyncGenerator<TItem> {
		let left = maxItems;
		for await (const page of pages()) {
			for (const item of getItems(page)) {
				if (left-- <= 0) return;
				yield item;
			}
		}
	}

	return {
		pages,
		all: () => Array.fromAsync(items()),
		[Symbol.asyncIterator]: items,
	};
}
