import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import type { Notification } from "@/lib/collab/types";

// Mocks must be declared before importing the component under test.
const sessionMock = vi.fn();
const notificationsMock = vi.fn();

vi.mock("@/lib/backend/session", () => ({
  useSession: () => sessionMock(),
}));

vi.mock("@/lib/collab/hooks", () => ({
  useNotifications: () => notificationsMock(),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: (props: React.AnchorHTMLAttributes<HTMLAnchorElement> & { to?: string }) => (
    <a href={props.to ?? "#"} onClick={props.onClick} className={props.className}>
      {props.children}
    </a>
  ),
}));

import { NotificationsBell } from "@/components/collab/notifications-bell";

function mkNotification(overrides: Partial<Notification> = {}): Notification {
  return {
    id: "n1",
    userId: "u1",
    kind: "mention",
    title: "You were mentioned",
    body: "Alice tagged you in a comment",
    link: "/assessments/a1",
    entityType: "assessment",
    entityId: "a1",
    readAt: null,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe("<NotificationsBell />", () => {
  beforeEach(() => {
    sessionMock.mockReset();
    notificationsMock.mockReset();
  });

  it("renders nothing when signed out", () => {
    sessionMock.mockReturnValue({ session: null, ready: true });
    notificationsMock.mockReturnValue({
      items: [],
      unread: 0,
      setRead: vi.fn(),
      markAll: vi.fn(),
    });
    const { container } = render(<NotificationsBell />);
    expect(container.firstChild).toBeNull();
  });

  it("renders unread badge and opens dropdown on click", () => {
    sessionMock.mockReturnValue({ session: { user: { id: "u1" } }, ready: true });
    notificationsMock.mockReturnValue({
      items: [mkNotification(), mkNotification({ id: "n2", title: "Review requested" })],
      unread: 2,
      setRead: vi.fn(),
      markAll: vi.fn(),
    });
    render(<NotificationsBell />);
    const btn = screen.getByLabelText(/Notifications \(2 unread\)/i);
    expect(btn).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    fireEvent.click(btn);
    expect(screen.getByText("You were mentioned")).toBeInTheDocument();
    expect(screen.getByText("Review requested")).toBeInTheDocument();
  });

  it("shows empty state when no notifications", () => {
    sessionMock.mockReturnValue({ session: { user: { id: "u1" } }, ready: true });
    notificationsMock.mockReturnValue({
      items: [],
      unread: 0,
      setRead: vi.fn(),
      markAll: vi.fn(),
    });
    render(<NotificationsBell />);
    fireEvent.click(screen.getByLabelText(/Notifications/));
    expect(screen.getByText(/all caught up/i)).toBeInTheDocument();
  });

  it("calls markAll when 'Mark all read' clicked", () => {
    const markAll = vi.fn().mockResolvedValue(undefined);
    sessionMock.mockReturnValue({ session: { user: { id: "u1" } }, ready: true });
    notificationsMock.mockReturnValue({
      items: [mkNotification()],
      unread: 1,
      setRead: vi.fn(),
      markAll,
    });
    render(<NotificationsBell />);
    fireEvent.click(screen.getByLabelText(/Notifications/));
    fireEvent.click(screen.getByText(/Mark all read/i));
    expect(markAll).toHaveBeenCalledTimes(1);
  });

  it("caps large unread counts at '9+'", () => {
    sessionMock.mockReturnValue({ session: { user: { id: "u1" } }, ready: true });
    notificationsMock.mockReturnValue({
      items: [],
      unread: 42,
      setRead: vi.fn(),
      markAll: vi.fn(),
    });
    render(<NotificationsBell />);
    expect(screen.getByText("9+")).toBeInTheDocument();
  });
});
