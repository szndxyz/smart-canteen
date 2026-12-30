import type { CatalogItem, CatalogProduct } from "../api";
import { imgUrl } from "../assets";
import { money } from "../cart";
import { useImagesLoaded } from "../hooks";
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



export default function Shop({
  shop,
  category,
  products,
  cartCount,
  onBack,
  onOpenProduct,
  onOpenCart,
}: Props) {
  const firstImages = products.slice(0, 4).map((product) => imgUrl(product.image));
  const imagesReady = useImagesLoaded(firstImages, products.length > 0);
  const cartReady = products.length === 0 || imagesReady;
  return (
    <section className="screen shop-screen">
      <button type="button" className="bare-icon shop-back" onClick={onBack} aria-label="Back">
        <img src="/figma/arrow-left.svg" alt="" />
      </button>

      <header className="shop-head">
        <span className="shop-head-photo">
          <img src={imgUrl(shop.image)} alt="" loading="lazy" decoding="async" width={40} height={40} />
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
                  <img src={imgUrl(product.image)} alt="" loading="lazy" decoding="async" />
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

      {cartReady && (
        <button type="button" className="glass icon-circle cart-fab" onClick={onOpenCart} aria-label="Cart">
          <img src="/figma/cart-icon.svg" alt="" />
          {cartCount > 0 && <span className="cart-badge">{cartCount > 99 ? "99+" : cartCount}</span>}
        </button>
      )}
    </section>
  );
}
