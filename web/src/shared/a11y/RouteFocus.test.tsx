import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';

import { RouteFocus } from './RouteFocus';
import { usePageTitle } from './usePageTitle';

function Page({
  title,
  to,
  heading = true,
}: {
  title: string;
  to: string;
  heading?: boolean;
}) {
  usePageTitle(title);
  return (
    <>
      {heading && <h1>{title}</h1>}
      <Link to={to}>Next</Link>
    </>
  );
}

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <main id="main" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<Page title="Home" to="/services" />} />
          <Route
            path="/services"
            element={<Page title="Services" to="/services" />}
          />
          <Route
            path="/runs/dead/*"
            element={
              <>
                <Page title="Failed runs" to="/runs/dead/1" />
                <Link to="/workflows/1/runs">Loading</Link>
              </>
            }
          />
          <Route
            path="/workflows/1/runs"
            element={<Page title="History" to="/" heading={false} />}
          />
        </Routes>
      </main>
      <RouteFocus />
    </MemoryRouter>,
  );
}

describe('RouteFocus', () => {
  it('moves the focus to the title of the new page', async () => {
    renderAt('/');
    expect(document.title).toBe('Home · AREA');

    await userEvent.click(screen.getByRole('link', { name: 'Next' }));

    expect(document.title).toBe('Services · AREA');
    expect(screen.getByRole('heading', { name: 'Services' })).toHaveFocus();
  });

  it('moves it to the named content while the page has no title yet', async () => {
    renderAt('/runs/dead');
    await userEvent.click(screen.getByRole('link', { name: 'Loading' }));

    expect(screen.getByRole('main', { name: 'History' })).toHaveFocus();
  });

  it('leaves the focus alone when only the selected run changes', async () => {
    renderAt('/runs/dead');
    const link = screen.getByRole('link', { name: 'Next' });

    await userEvent.click(link);

    expect(link).toHaveFocus();
  });
});
