import type { XPost } from "../../integrations/x/xApiTypes.js";

export type XPostType = "ORIGINAL" | "REPLY" | "QUOTE" | "RETWEET";

export function extractXPostRelationships(input: {
  post: XPost;
  referencedPosts?: XPost[];
  users?: Array<{ id: string; username: string }>;
}) {
  const references = input.post.referenced_tweets ?? [];
  const byPostId = new Map((input.referencedPosts ?? []).map((post) => [post.id, post]));
  const byUsername = new Map((input.users ?? []).map((user) => [user.username.toLowerCase(), user.id]));
  const quote = references.find((reference) => reference.type === "quoted");
  const isReply = references.some((reference) => reference.type === "replied_to") || Boolean(input.post.in_reply_to_user_id);
  const isRetweet = references.some((reference) => reference.type === "retweeted");
  const postType: XPostType = isRetweet ? "RETWEET" : quote ? "QUOTE" : isReply ? "REPLY" : "ORIGINAL";
  const mentions = input.post.entities?.mentions ?? [];
  const mentionedUsernames = Array.from(new Set(mentions.map((mention) => mention.username).filter(Boolean)));
  const mentionedAccountIds = Array.from(new Set(mentions
    .map((mention) => mention.id ?? byUsername.get(mention.username.toLowerCase()))
    .filter((id): id is string => Boolean(id))));
  return {
    postType,
    conversationId: input.post.conversation_id ?? input.post.id,
    repliedToAccountId: input.post.in_reply_to_user_id ?? null,
    quotedAccountId: quote ? byPostId.get(quote.id)?.author_id ?? null : null,
    mentionedAccountIds,
    mentionedUsernames,
    referencedPostIds: Array.from(new Set(references.map((reference) => reference.id)))
  };
}
