import { ApolloClient, InMemoryCache, HttpLink, split } from '@apollo/client';
import { GraphQLWsLink } from '@apollo/client/link/subscriptions';
import { createClient } from 'graphql-ws';
import { getMainDefinition } from '@apollo/client/utilities';

export const createApolloClient = (accessToken: string | undefined) => {
  // CRITICAL: We NO LONGER inject x-hasura-admin-secret or forge x-hasura-user-id.
  // We send the cryptographically signed JWT to Hasura.
  const headers: Record<string, string> = accessToken ? {
    'Authorization': `Bearer ${accessToken}`
  } : {};

  const httpLink = new HttpLink({
    uri: 'http://localhost:8080/v1/graphql',
    headers
  });

  const wsLink = new GraphQLWsLink(createClient({
    url: 'ws://localhost:8080/v1/graphql',
    connectionParams: () => {
       return { headers };
    }
  }));

  const splitLink = split(
    ({ query }) => {
      const definition = getMainDefinition(query);
      return (
        definition.kind === 'OperationDefinition' &&
        definition.operation === 'subscription'
      );
    },
    wsLink,
    httpLink,
  );

  return new ApolloClient({
    link: splitLink,
    cache: new InMemoryCache(),
  });
};
