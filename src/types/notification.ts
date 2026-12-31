export type NotificationType = "comment_reply" | "comment_reaction";

export interface UserNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  link: string;
  image?: string;
  movieSlug?: string;
  movieTitle?: string;
  episodeName?: string;
  reactionType?: string;
  reactionCount?: number;
  // --- Reply / Interaction notification ---
  commentId?: string;    // ID của comment gốc được reply hoặc react
  replierName?: string;  // Tên người reply / react
  replierAvatar?: string;
  isRead: boolean;
  createdAt: number;
}

