import { Controller, Get, Header, Inject, Param, Query } from '@nestjs/common';
import { CatalogCategoriesQueryDto, CatalogListingDetailQueryDto, CatalogListingsQueryDto } from './catalog.dto.js';
import { CatalogService } from './catalog.service.js';

@Controller('catalog')
export class CatalogController {
  constructor(@Inject(CatalogService) private readonly catalog: CatalogService) {}

  @Get('categories')
  @Header('Cache-Control', 'public, max-age=60')
  categories(@Query() query: CatalogCategoriesQueryDto) {
    return this.catalog.categories(query);
  }

  @Get('sellers')
  @Header('Cache-Control', 'public, max-age=60')
  sellers() {
    return this.catalog.sellers();
  }

  @Get('sellers/:slug')
  @Header('Cache-Control', 'public, max-age=60')
  seller(@Param('slug') slug: string, @Query() query: CatalogListingsQueryDto) {
    return this.catalog.sellerDetails(slug, query);
  }

  @Get('listings')
  listings(@Query() query: CatalogListingsQueryDto) {
    return this.catalog.listings(query);
  }

  @Get('listings/:slug')
  @Header('Cache-Control', 'public, max-age=60')
  listing(@Param('slug') slug: string, @Query() query: CatalogListingDetailQueryDto) {
    return this.catalog.listingDetails(slug, query);
  }
}
