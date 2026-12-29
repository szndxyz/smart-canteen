import type { CatalogItem, CatalogProduct } from "../api";
import { money } from "../cart";
import "./Shop.css";

type Props = {
  shop: CatalogItem;
  category?: string;
  products: CatalogProduct[];
  cartCount: number;
  onBack: () => void;
  onOpenProduct: (id: string) => void;
  onOpenCart: () => void;
};

// Shop detail page: a modular grid of food cards (photo on top, name and price
// below). Tapping a card opens the product page for ordering.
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

      <div className="shop-list shop-food-list">
        {products.length === 0 ? (
          <p className="search-empty">This shop has no items yet.</p>
        ) : (
          <div className="shop-grid">
            {products.map((product) => (
              <button
                type="button"
                key={product.id}
                className={"food-card" + (product.available ? "" : " is-unavailable")}
                onClick={() => product.available && onOpenProduct(product.id)}
                disabled={!product.available}
                aria-label={
                  (product.available ? product.name : `${product.name}, sold out`) +
                  (product.available ? `, $${money(product.price)}` : "")
                }
              >
                <span className="food-card-photo">
                  <img src={product.image} alt="" />
                </span>
                <span className="food-card-body">
                  <span className="food-card-name">{product.name}</span>
                  <span className="food-card-price">
                    {product.available ? `$${money(product.price)}` : "Sold out"}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      <button type="button" className="glass icon-circle cart-fab" onClick={onOpenCart} aria-label="Cart">
        <img src="/figma/cart-icon.svg" alt="" />
        {cartCount > 0 && <span className="cart-badge">{cartCount > 99 ? "99+" : cartCount}</span>}
      </button>
    </section>
  );
}
