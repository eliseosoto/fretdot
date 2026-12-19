import { render, screen } from '@testing-library/svelte';
import UpdateToast from '../../src/components/UpdateToast.svelte';

describe('UpdateToast', () => {
  it('renders a manual popover status region cleanly when no update waits', () => {
    render(UpdateToast);
    const toast = screen.getByRole('status', { hidden: true });
    expect(toast).toHaveAttribute('popover', 'manual');
    expect(toast).toHaveAttribute('data-open', 'false');
    expect(screen.queryByRole('button', { name: 'Reload' })).toBeNull();
  });
});
