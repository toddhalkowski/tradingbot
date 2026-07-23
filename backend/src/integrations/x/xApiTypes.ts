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
};

export type XRecentSearchResponse = {
  data?: XPost[];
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
