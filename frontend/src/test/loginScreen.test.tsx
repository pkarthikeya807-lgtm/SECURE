import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LoginScreen } from '../components/LoginScreen';

const mockLogin = vi.fn();

vi.mock('../context/MatrixContext', () => ({
  useMatrix: () => ({
    config: {
      appName: 'Our Private Space',
      homeserverUrl: 'https://matrix.example.com',
      serverName: 'example.com',
      allowedUserIds: ['@alice:example.com', '@bob:example.com'],
      isConfigured: true,
      isHttpsEnforced: true,
    },
    authStatus: 'unauthenticated',
    authError: null,
    login: mockLogin,
    theme: 'dark',
    setTheme: vi.fn(),
  }),
}));

describe('LoginScreen', () => {
  it('renders private sign-in form with no public registration or social links', () => {
    render(<LoginScreen />);
    expect(screen.getByText('Our Private Space')).toBeInTheDocument();
    expect(screen.getByText(/Public sign-up is disabled/i)).toBeInTheDocument();
    expect(screen.queryByText(/create account/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/sign up/i)).not.toBeInTheDocument();
  });

  it('submits credentials to login handler and clears password field', async () => {
    render(<LoginScreen />);
    const userInput = screen.getByLabelText(/Username or Matrix ID/i);
    const passInput = screen.getByLabelText(/^Password$/i) as HTMLInputElement;

    fireEvent.change(userInput, { target: { value: '@alice:example.com' } });
    fireEvent.change(passInput, { target: { value: 'StrongUnique#Pass99' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith('@alice:example.com', 'StrongUnique#Pass99');
    });
    expect(passInput.value).toBe('');
  });
});
