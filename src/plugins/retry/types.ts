import type { RetryOverrides } from "../../client/types";
import type { RequestContext } from "../../context/RequestContext";

export interface RetryPluginOptions extends RetryOverrides {
	/**
	 * Applies these settings only when the predicate returns true, for example to
	 * requests with a certain tag.
	 */
	when?: (ctx: RequestContext) => boolean;
}
