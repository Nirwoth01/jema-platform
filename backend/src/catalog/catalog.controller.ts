import { Controller, Get, Header, Inject, Query } from '@nestjs/common';
import { CatalogCategoriesQueryDto, CatalogListingsQueryDto } from './catalog.dto.js';
import { CatalogService } from './catalog.service.js';

@Controller('catalog')
export class CatalogController {
  constructor(@Inject(CatalogService) private readonly catalog: CatalogService) {}

  @Get('categories')
  @Header('Cache-Control', 'public, max-age=60')
  categories(@Query() query: CatalogCategoriesQueryDto) {
    return this.catalog.categories(query);
  }

  @Get('listings')
  listings(@Query() query: CatalogListingsQueryDto) {
    return this.catalog.listings(query);
  }
}
