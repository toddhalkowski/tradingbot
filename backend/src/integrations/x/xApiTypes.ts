export type XPublicMetrics = {
  like_count?: number;
  reply_count?: number;
  retweet_count?: number;
  quote_count?: number;
};

export type XPost = {
  id: string;
  author_id: string;
  text: string;
  created_at: string;
  public_metrics?: XPublicMetrics;
  conversation_id?: string;
  in_reply_to_user_id?: string;
  referenced_tweets?: Array<{ type: "replied_to" | "quoted" | "retweeted"; id: string }>;
  entities?: {
    mentions?: Array<{ id?: string; username: string }>;
  };
};

export type XRecentSearchResponse = {
  data?: XPost[];
  includes?: {
    users?: Array<{
      id: string;
      username: string;
      name?: string;
      public_metrics?: Record<string, number>;
    }>;
    tweets?: XPost[];
  };
  meta?: {
    newest_id?: string;
    oldest_id?: string;
    result_count?: number;
    next_token?: string;
  };
};

export type XRecentCountsResponse = {
  data?: Array<{
    start: string;
    end: string;
    tweet_count: number;
  }>;
  meta?: {
    total_tweet_count?: number;
  };
};

export type XUser = {
  id: string;
  username: string;
  name?: string;
  created_at?: string;
  verified?: boolean;
  is_identity_verified?: boolean;
  verified_type?: string;
  protected?: boolean;
  public_metrics?: {
    followers_count?: number;
    following_count?: number;
    tweet_count?: number;
    listed_count?: number;
  };
};

export type XUsersByUsernamesResponse = {
  data?: XUser[];
  errors?: Array<{ value?: string; detail?: string; title?: string }>;
};
