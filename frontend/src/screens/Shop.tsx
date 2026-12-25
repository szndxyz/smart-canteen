import type { CatalogItem, CatalogProduct } from "../api";
import { money } from "../cart";

type Props = {
  shop: CatalogItem;
  category?: string;
  products: CatalogProduct[];
  cartCount: number;
  onBack: () => void;
  onOpenProduct: (id: string) => void;
  onOpenCart: () => void;
};

// Shop detail page: lists what one shop sells and opens the product page for
// ordering (toppings / side options are filtered to that shop there).
export default function Shop({
  shop,
  category,
  products,
  cartCount,
  onBack,
  onOpenProduct,
  onOpenCart,
}: Props) {
  return (
    <section className="screen shop-screen">
      <button type="button" className="bare-icon shop-back" onClick={onBack} aria-label="Back">
        <img src="/figma/arrow-left.svg" alt="" />
      </button>

      <header className="shop-head">
        <span className="shop-head-photo">
          <img src={shop.image} alt="" />
        </span>
        <span className="shop-head-text">
          <h1 className="shop-head-name">{shop.name}</h1>
          {category && <span className="shop-head-category">{category}</span>}
        </span>
      </header>

      <div className="shop-list">
        {products.length === 0 ? (
          <p className="search-empty">This shop has no items yet.</p>
        ) : (
          products.map((product) => (
            <button
              type="button"
              key={product.id}
              className={"search-row shop-row" + (product.available ? "" : " is-unavailable")}
              onClick={() => product.available && onOpenProduct(product.id)}
              disabled={!product.available}
            >
              <span className="search-row-photo">
                <img src={product.image} alt="" />
              </span>
              <span className="search-row-text">
                <span className="search-row-name">{product.name}</span>
                {product.available ? (
                  <span className="search-row-price">${money(product.price)}</span>
                ) : (
                  <span className="search-row-price">Sold out</span>
                )}
              </span>
              {product.available && (
                <img className="search-row-arrow" src="/figma/arrow-left.svg" alt="" />
              )}
            </button>
          ))
        )}
      </div>

      <button type="button" className="glass icon-circle cart-fab" onClick={onOpenCart} aria-label="Cart">
        <img src="/figma/cart-icon.svg" alt="" />
        {cartCount > 0 && <span className="cart-badge">{cartCount > 99 ? "99+" : cartCount}</span>}
      </button>
    </section>
  );
}
