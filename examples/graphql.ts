/** Typed GraphQL on AniList's public API. */
import {
	createClient,
	gql,
	isGraphQLRequestError,
} from "@api-wrappers/api-core";

interface MediaQuery {
	Media: { id: number; title: { romaji: string }; episodes: number | null };
}

const client = createClient({
	baseUrl: "https://graphql.anilist.co",
	retry: { maxAttempts: 3 },
});

const GET_MEDIA = gql`
	query GetMedia($id: Int) {
		Media(id: $id) {
			id
			title {
				romaji
			}
			episodes
		}
	}
`;

const { Media } = await client.graphql<MediaQuery, { id: number }>("/", {
	query: GET_MEDIA,
	variables: { id: 1 },
});
console.log(`${Media.title.romaji}: ${Media.episodes} episodes`);

try {
	await client.graphql("/", { query: "query { Media(id: 1) { nope } }" });
} catch (error) {
	if (!isGraphQLRequestError(error)) throw error;
	console.log(error.graphqlErrors[0]?.message);
}
