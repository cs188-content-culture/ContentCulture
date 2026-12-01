
-- Add public/private visibility to existing lists
IF COL_LENGTH('dbo.Lists', 'is_public') IS NULL
BEGIN
    ALTER TABLE dbo.Lists
    ADD is_public BIT NOT NULL
        CONSTRAINT DF_Lists_is_public DEFAULT 0;
END;
