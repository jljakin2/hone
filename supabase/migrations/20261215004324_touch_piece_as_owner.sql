-- Ideas are also deleted by cascade when an account or a piece goes, by roles
-- that cannot update pieces themselves. The trigger runs as its owner. It is
-- not exposed and changes only the edit time of the piece whose idea changed,
-- a change the caller's own row-level security already allowed.
alter function private.touch_piece() security definer;
