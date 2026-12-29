-- Add optional moneyRequested amount (ETB) to site visits
ALTER TABLE `SiteVisitReport`
  ADD COLUMN `moneyRequested` DECIMAL(12, 2) NULL AFTER `purpose`;
