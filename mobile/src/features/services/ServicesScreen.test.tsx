import type { About, LinkedService } from '@area/shared';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';

import App from '../../App';
import { i18n } from '../../i18n';
import { clearToken, writeToken } from '../../storage/tokenStorage';
import { jsonResponse } from '../../testUtils';

const SERVER_URL = 'http://10.0.2.2:8080';

const sampleAbout: About = {
  client: { host: '10.0.2.2' },
  server: {
    schema_version: 1,
    current_time: 1795217823,
    services: [
      {
        name: 'github',
        description: 'GitHub repositories and issues.',
        oauth2: true,
        actions: [
          {
            name: 'new_issue',
            type: 'github.new_issue',
            description: 'Triggers when a new issue is opened.',
            inputs: [
              {
                key: 'repo',
                type: 'string',
                required: true,
                description: 'owner/repo',
              },
            ],
            outputs: [],
          },
        ],
        reactions: [
          {
            name: 'create_comment',
            type: 'github.create_comment',
            description: 'Posts a comment on an issue.',
            inputs: [],
            outputs: [],
          },
        ],
      },
      {
        name: 'spotify',
        description: 'Spotify library and playlists.',
        oauth2: true,
        actions: [
          {
            name: 'new_saved_track',
            type: 'spotify.new_saved_track',
            description: 'Triggers when a track is saved.',
            inputs: [],
            outputs: [],
          },
        ],
        reactions: [],
      },
      {
        name: 'openweather',
        description: 'Weather forecasts and thresholds.',
        oauth2: false,
        actions: [
          {
            name: 'temp_exceeds',
            type: 'openweather.temp_exceeds',
            description: 'Triggers when temperature exceeds a threshold.',
            inputs: [
              {
                key: 'city',
                type: 'string',
                required: true,
                description: 'City name',
              },
              {
                key: 'threshold',
                type: 'number',
                required: true,
                description: 'Celsius threshold',
              },
            ],
            outputs: [],
          },
        ],
        reactions: [],
      },
    ],
  },
};

const sampleLinked: LinkedService[] = [
  {
    service: 'github',
    scopes: 'repo read:user',
    linked_at: '2026-11-29T10:00:00Z',
  },
];

function mockServicesApi(options?: {
  aboutResponses?: Response[];
  linkedResponses?: Response[];
}) {
  let aboutCalls = 0;
  let linkedCalls = 0;
  const aboutList = options?.aboutResponses ?? [jsonResponse(200, sampleAbout)];
  const linkedList = options?.linkedResponses ?? [
    jsonResponse(200, sampleLinked),
  ];

  globalThis.fetch = jest.fn(async (url: string) => {
    if (url.endsWith('/about.json')) {
      return aboutList[Math.min(aboutCalls++, aboutList.length - 1)];
    }
    if (url.endsWith('/services')) {
      return linkedList[Math.min(linkedCalls++, linkedList.length - 1)];
    }
    if (url.endsWith('/workflows')) {
      return jsonResponse(200, []);
    }
    return jsonResponse(200, { id: 'u1', email: 'alice@example.com' });
  }) as jest.Mock;
}

async function openServicesScreen() {
  await render(<App />);
  await fireEvent.press(await screen.findByTestId('home-open-services'));
}

afterEach(() => {
  jest.restoreAllMocks();
});

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  await AsyncStorage.setItem('area.serverUrl', SERVER_URL);
  await clearToken();
  await writeToken('valid-jwt');
  await i18n.changeLanguage('en');
});

describe('ServicesScreen', () => {
  it('renders services, actions, reactions, and OAuth2 link status dynamically from /about.json and /services', async () => {
    mockServicesApi();

    await openServicesScreen();

    const githubCard = await screen.findByTestId('service-github');
    expect(within(githubCard).getByText('Linked')).toBeOnTheScreen();
    expect(
      within(githubCard).getByText('Permissions: repo read:user'),
    ).toBeOnTheScreen();
    expect(
      within(githubCard).getByTestId('service-node-github.new_issue'),
    ).toBeOnTheScreen();
    expect(
      within(githubCard).getByTestId('service-node-github.create_comment'),
    ).toBeOnTheScreen();

    const spotifyCard = screen.getByTestId('service-spotify');
    expect(within(spotifyCard).getByText('Not linked')).toBeOnTheScreen();
    expect(
      within(spotifyCard).getByTestId('service-node-spotify.new_saved_track'),
    ).toBeOnTheScreen();

    const weatherCard = screen.getByTestId('service-openweather');
    expect(
      within(weatherCard).getByText('No account link needed'),
    ).toBeOnTheScreen();
    expect(
      within(weatherCard).getByText('2 parameters: city, threshold'),
    ).toBeOnTheScreen();
  });

  it('refreshes services on pull-to-refresh', async () => {
    const updatedAbout: About = {
      ...sampleAbout,
      server: {
        ...sampleAbout.server,
        services: [
          ...sampleAbout.server.services,
          {
            name: 'telegram',
            description: 'Telegram bot notifications.',
            oauth2: false,
            actions: [],
            reactions: [
              {
                name: 'send_text',
                type: 'telegram.send_text',
                description: 'Sends a message.',
                inputs: [],
                outputs: [],
              },
            ],
          },
        ],
      },
    };
    mockServicesApi({
      aboutResponses: [
        jsonResponse(200, sampleAbout), // HomeScreen initial load
        jsonResponse(200, sampleAbout), // ServicesScreen initial load
        jsonResponse(200, updatedAbout), // ServicesScreen pull-to-refresh
      ],
    });

    await openServicesScreen();

    expect(await screen.findByTestId('service-github')).toBeOnTheScreen();
    expect(screen.queryByTestId('service-telegram')).not.toBeOnTheScreen();

    const scrollView = screen.getByTestId('services-screen');
    await act(async () => {
      await scrollView.props.refreshControl.props.onRefresh();
    });

    expect(await screen.findByTestId('service-telegram')).toBeOnTheScreen();
  });

  it('shows an empty state when /about.json returns no services', async () => {
    mockServicesApi({
      aboutResponses: [
        jsonResponse(200, {
          client: { host: '10.0.2.2' },
          server: { schema_version: 1, current_time: 0, services: [] },
        }),
      ],
    });

    await openServicesScreen();

    expect(await screen.findByTestId('services-empty')).toBeOnTheScreen();
  });

  it('shows an error alert when loading fails and recovers on retry', async () => {
    mockServicesApi({
      aboutResponses: [
        jsonResponse(200, sampleAbout), // HomeScreen initial load
        jsonResponse(500, { error: 'internal_error' }), // ServicesScreen initial load
        jsonResponse(200, sampleAbout), // ServicesScreen retry
      ],
    });

    await openServicesScreen();

    expect(await screen.findByTestId('services-error')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByTestId('service-github')).toBeOnTheScreen();
  });

  it('renders labels in Spanish', async () => {
    await i18n.changeLanguage('es');
    mockServicesApi();

    await openServicesScreen();

    const githubCard = await screen.findByTestId('service-github');
    expect(within(githubCard).getByText('Vinculado')).toBeOnTheScreen();
    expect(
      within(screen.getByTestId('service-spotify')).getByText('No vinculado'),
    ).toBeOnTheScreen();
  });
});
